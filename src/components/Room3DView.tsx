'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Boxes,
  DoorOpen,
  Map as MapIcon,
  Printer,
  RotateCcw,
  ScanEye,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ExamMeta, Room, Student } from '@/types/exam';
import {
  EMPTY_SEAT_HEX,
  getClassHexColor,
  getRoomCapacity,
  getSeatPositionName,
} from '@/lib/seatingEngine';
import type { BenchGroup } from '@/components/RoomChart';

export type CameraPreset = 'overview' | 'door' | 'top' | 'invigilator';

interface Room3DViewProps {
  room: Room;
  benches: BenchGroup[];
  studentMap: Map<string, Student>;
  allClasses: string[];
  meta: ExamMeta;
  selectedSeatId: string | null;
  matchedSeatIds: Set<string>;
  /** First search match inside the current room — camera flies to that bench. */
  focusSeatId?: string | null;
  onSeatClick: (seatId: string) => void;
  onPrintRoom: () => void;
}

interface ContentData {
  benches: BenchGroup[];
  studentMap: Map<string, Student>;
  allClasses: string[];
  meta: ExamMeta;
}

interface SceneApi {
  updateContent: (data: ContentData) => void;
  updateHighlights: (selectedSeatId: string | null, matchedSeatIds: Set<string>) => void;
  focusSeat: (seatId: string) => void;
  setPreset: (preset: CameraPreset) => void;
}

interface SeatRef {
  benchIndex: number;
  seatIndex: number;
  cushion: THREE.Mesh;
  cushionMat: THREE.MeshStandardMaterial;
  matMat: THREE.MeshStandardMaterial;
}

interface PlateRef {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
}

interface LegendEntry {
  label: string;
  base: string;
  soft: string;
  ink: string;
}

interface PlateSeat {
  label: string;
  occupied: boolean;
  symbol: string;
  name: string;
  className: string;
  base: string;
  soft: string;
  ink: string;
}

const FONT_STACK = '"Segoe UI", "Inter", system-ui, -apple-system, sans-serif';

const PRESETS: { key: CameraPreset; label: string; short: string; icon: React.ElementType }[] = [
  { key: 'overview', label: 'Room Overview', short: 'Overview', icon: Boxes },
  { key: 'door', label: 'Door Chart View', short: 'Door Chart', icon: DoorOpen },
  { key: 'top', label: 'Top-Down', short: 'Top-Down', icon: MapIcon },
  { key: 'invigilator', label: 'Invigilator View', short: 'Invigilator', icon: ScanEye },
];

/* ------------------------------------------------------------------ */
/* Canvas helpers                                                      */
/* ------------------------------------------------------------------ */

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const value = String(text ?? '');
  if (ctx.measureText(value).width <= maxWidth) return value;
  let out = value;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawLegend(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  y: number,
  entries: LegendEntry[],
  fontPx: number
) {
  if (entries.length === 0) return;
  ctx.font = `600 ${fontPx}px ${FONT_STACK}`;
  const h = fontPx + 16;
  const widths = entries.map((e) => ctx.measureText(e.label).width + fontPx * 2.1 + 12);
  const gap = 10;
  const total = widths.reduce((a, b) => a + b, 0) + gap * (entries.length - 1);
  let x = centerX - total / 2;

  entries.forEach((entry, i) => {
    const w = widths[i];
    ctx.fillStyle = entry.soft;
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.strokeStyle = entry.base;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = entry.base;
    ctx.beginPath();
    ctx.arc(x + fontPx * 0.95, y + h / 2, fontPx * 0.34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = entry.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(entry.label, x + fontPx * 1.55, y + h / 2 + 1);
    x += w + gap;
  });
}

function drawWhiteboard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: {
    school: string;
    examTitle: string;
    roomLabel: string;
    date: string;
    shift: string;
    seated: number;
    capacity: number;
    legend: LegendEntry[];
  }
) {
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(1, '#eef2f7');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#0f172a';
  roundRectPath(ctx, 6, 6, w - 12, 92, 18);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 38px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, data.school, w - 70), w / 2, 53);

  ctx.fillStyle = '#334155';
  ctx.font = `600 30px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, data.examTitle, w - 90), w / 2, 145);

  ctx.fillStyle = '#0f172a';
  ctx.font = `800 46px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, data.roomLabel, w - 90), w / 2, 212);

  ctx.strokeStyle = '#dbe3ec';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(70, 248);
  ctx.lineTo(w - 70, 248);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `500 25px ${FONT_STACK}`;
  const info = [data.date, data.shift, `Seated ${data.seated} / ${data.capacity}`]
    .filter(Boolean)
    .join('     •     ');
  ctx.fillText(fitText(ctx, info, w - 120), w / 2, 282);

  drawLegend(ctx, w / 2, 330, data.legend, 18);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 18px ${FONT_STACK}`;
  ctx.fillText('Seat colours match the 2D seating map and printed chart', w / 2, h - 30);
}

function drawBenchPlate(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  benchIndex: number,
  seats: PlateSeat[]
) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  roundRectPath(ctx, 3, 3, w - 6, h - 6, 16);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  roundRectPath(ctx, 3, 3, w - 6, h - 6, 16);
  ctx.stroke();

  ctx.save();
  roundRectPath(ctx, 3, 3, w - 6, h - 6, 16);
  ctx.clip();
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, w, 46);
  ctx.restore();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 19px ${FONT_STACK}`;
  ctx.fillText(`BENCH ${benchIndex}`, 16, 24);

  const occupied = seats.filter((s) => s.occupied).length;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillText(`${occupied}/${seats.length} SEATED`, w - 16, 24);

  const n = Math.max(1, seats.length);
  const pad = 13;
  const top = 58;
  const colW = (w - pad * 2) / n;

  seats.forEach((seat, i) => {
    const x = pad + i * colW;
    if (i > 0) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, top + 6);
      ctx.lineTo(x, h - 14);
      ctx.stroke();
    }

    ctx.fillStyle = seat.occupied ? seat.base : '#cbd5e1';
    ctx.beginPath();
    ctx.arc(x + 10, top + 12, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#64748b';
    ctx.font = `700 11px ${FONT_STACK}`;
    ctx.fillText(seat.label.toUpperCase(), x + 22, top + 12);

    if (!seat.occupied) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = `italic 500 15px ${FONT_STACK}`;
      ctx.fillText('Empty seat', x + 8, top + 52);
      return;
    }

    ctx.fillStyle = seat.ink;
    ctx.font = `700 20px ${FONT_STACK}`;
    ctx.fillText(fitText(ctx, seat.symbol ? `#${seat.symbol}` : '—', colW - 22), x + 8, top + 40);

    ctx.fillStyle = '#1f2937';
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(fitText(ctx, seat.name, colW - 18), x + 8, top + 64);

    ctx.font = `600 12px ${FONT_STACK}`;
    const classLabel = fitText(ctx, seat.className, colW - 34);
    const tw = ctx.measureText(classLabel).width;
    ctx.fillStyle = seat.soft;
    roundRectPath(ctx, x + 8, top + 80, tw + 18, 22, 11);
    ctx.fill();
    ctx.fillStyle = seat.ink;
    ctx.fillText(classLabel, x + 17, top + 91);
  });
}

function drawDoorChart(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: {
    school: string;
    examTitle: string;
    roomLabel: string;
    date: string;
    shift: string;
    seated: number;
    capacity: number;
    legend: LegendEntry[];
    benches: { benchIndex: number; seats: PlateSeat[] }[];
  }
) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  // Header band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(12, 12, w - 24, 178);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 44px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, data.school, w - 90), w / 2, 62);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `600 25px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, data.examTitle, w - 130), w / 2, 112);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 19px ${FONT_STACK}`;
  ctx.fillText('D O O R   S E A T I N G   C H A R T', w / 2, 158);

  // Room band
  ctx.fillStyle = '#111827';
  ctx.font = `800 44px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, data.roomLabel, w - 100), w / 2, 240);

  ctx.fillStyle = '#475569';
  ctx.font = `500 22px ${FONT_STACK}`;
  const info = [data.date, data.shift].filter(Boolean).join('     •     ');
  ctx.fillText(fitText(ctx, info, w - 220), w / 2, 288);

  // Capacity pill
  const capText = `${data.seated} / ${data.capacity}`;
  ctx.font = `800 24px ${FONT_STACK}`;
  const capW = ctx.measureText(capText).width + 46;
  ctx.fillStyle = '#e0e7ff';
  roundRectPath(ctx, w - capW - 36, 306, capW, 42, 21);
  ctx.fill();
  ctx.fillStyle = '#312e81';
  ctx.fillText(capText, w - capW / 2 - 36, 328);

  drawLegend(ctx, w / 2, 366, data.legend, 17);

  // Divider
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, 424);
  ctx.lineTo(w - 48, 424);
  ctx.stroke();

  // List heading
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 24px ${FONT_STACK}`;
  ctx.fillText('BENCH-WISE SEATING', 48, 456);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.fillText('LEFT  |  RIGHT', w - 48, 456);

  const listTop = 486;
  const listBottom = h - 62;
  const cols = data.benches.length > 14 ? 2 : 1;
  const perCol = Math.max(1, Math.ceil(data.benches.length / cols));
  const step = Math.min(72, (listBottom - listTop) / perCol);
  const colGap = 26;
  const colWidth = (w - 96 - colGap * (cols - 1)) / cols;
  const fs = Math.max(13, Math.min(18, step * 0.33));

  data.benches.forEach((bench, idx) => {
    const col = Math.floor(idx / perCol);
    const row = idx % perCol;
    const x = 48 + col * (colWidth + colGap);
    const y = listTop + row * step;
    const occupiedSeat = bench.seats.find((s) => s.occupied);
    const accent = occupiedSeat?.base ?? '#cbd5e1';

    if (row % 2 === 1) {
      ctx.fillStyle = '#eef2f7';
      ctx.fillRect(x - 8, y - 3, colWidth + 16, step - 4);
    }
    ctx.fillStyle = accent;
    ctx.fillRect(x - 8, y - 3, 4, step - 4);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 ${fs + 2}px ${FONT_STACK}`;
    ctx.fillText(`B${bench.benchIndex}`, x + 4, y + step / 2);

    const seatSlot = (colWidth - 46) / Math.max(1, bench.seats.length);
    bench.seats.forEach((seat, si) => {
      const sx = x + 46 + si * seatSlot;
      ctx.font = `500 ${fs}px ${FONT_STACK}`;
      ctx.fillStyle = seat.occupied ? '#1e293b' : '#94a3b8';
      const shortPos = seat.label.charAt(0).toUpperCase();
      const text = seat.occupied
        ? `${shortPos} · ${seat.symbol} · ${seat.name}`
        : `${shortPos} · —`;
      ctx.fillText(fitText(ctx, text, seatSlot - 10), sx, y + step / 2);
    });
  });

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 16px ${FONT_STACK}`;
  ctx.fillText(
    `${data.seated} of ${data.capacity} seats filled · Generated from the live seating plan`,
    w / 2,
    h - 30
  );
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export function Room3DView({
  room,
  benches,
  studentMap,
  allClasses,
  meta,
  selectedSeatId,
  matchedSeatIds,
  focusSeatId,
  onSeatClick,
  onPrintRoom,
}: Room3DViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<SceneApi | null>(null);
  const onSeatClickRef = useRef(onSeatClick);
  const [view, setView] = useState<CameraPreset>('overview');

  // Keep the newest click handler available to the imperative scene.
  useEffect(() => {
    onSeatClickRef.current = onSeatClick;
  }, [onSeatClick]);

  const legend: LegendEntry[] = React.useMemo(
    () =>
      allClasses.slice(0, 7).map((cls) => {
        const c = getClassHexColor(cls, allClasses);
        return { label: cls, ...c };
      }),
    [allClasses]
  );

  const capacity = getRoomCapacity(room);
  const seated = benches.reduce(
    (sum, b) => sum + b.seats.filter((s) => s.studentId !== null).length,
    0
  );

  /* ---------------- Scene build (once per room layout) ---------------- */
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef2f7');
    scene.fog = new THREE.Fog('#eef2f7', 34, 90);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('aria-label', `3D seating view of ${room.block} ${room.roomNumber}`);
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    /* ---- Layout metrics ---- */
    const cols = Math.max(1, room.columns);
    const rows = Math.max(1, Math.ceil(Math.max(1, room.benches) / cols));
    const nSeats = Math.max(1, room.seatsPerBench);
    const SEAT_W = 1.05;
    const BENCH_D = 0.74;
    const GAP_X = 0.58;
    const GAP_Z = 1.12;
    const AISLE = 1.45;
    const FRONT_ZONE = 3.5;
    const BACK_MARGIN = 1.9;
    const WALL_H = 3.0;

    const benchW = nSeats * SEAT_W + 0.3;
    const roomW = cols * benchW + (cols - 1) * GAP_X + AISLE * 2;
    const roomD = rows * BENCH_D + (rows - 1) * GAP_Z + FRONT_ZONE + BACK_MARGIN;

    const benchX = (col: number) =>
      -roomW / 2 + AISLE + benchW / 2 + col * (benchW + GAP_X);
    const benchZ = (row: number) =>
      -roomD / 2 + FRONT_ZONE + BENCH_D / 2 + row * (BENCH_D + GAP_Z);

    /* ---- Materials ---- */
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe8edf4, roughness: 0.96 });
    const wallTrimMat = new THREE.MeshStandardMaterial({ color: 0xc9d2dd, roughness: 0.72 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb08a5e, roughness: 0.68, metalness: 0.04 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.7 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.38, metalness: 0.72 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.42, metalness: 0.6 });
    const chairMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7 });

    /* ---- Floor ---- */
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 256;
    floorCanvas.height = 256;
    const floorCtx = floorCanvas.getContext('2d')!;
    floorCtx.fillStyle = '#ece7de';
    floorCtx.fillRect(0, 0, 256, 256);
    floorCtx.strokeStyle = '#d8d1c4';
    floorCtx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      floorCtx.beginPath();
      floorCtx.moveTo(i, 0);
      floorCtx.lineTo(i, 256);
      floorCtx.stroke();
      floorCtx.beginPath();
      floorCtx.moveTo(0, i);
      floorCtx.lineTo(256, i);
      floorCtx.stroke();
    }
    floorCtx.fillStyle = 'rgba(255,255,255,0.35)';
    floorCtx.fillRect(0, 0, 128, 128);
    floorCtx.fillRect(128, 128, 128, 128);

    const floorTexture = new THREE.CanvasTexture(floorCanvas);
    floorTexture.wrapS = THREE.RepeatWrapping;
    floorTexture.wrapT = THREE.RepeatWrapping;
    floorTexture.repeat.set(roomW / 2.6, roomD / 2.6);
    floorTexture.colorSpace = THREE.SRGBColorSpace;
    floorTexture.anisotropy = maxAnisotropy;

    const floorMat = new THREE.MeshStandardMaterial({ map: floorTexture, roughness: 0.9 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    scene.add(floor);

    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW * 6, roomD * 6),
      new THREE.MeshStandardMaterial({ color: 0xe4e9f0, roughness: 1 })
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.02;
    outerFloor.receiveShadow = true;
    scene.add(outerFloor);

    /* ---- Walls (back + sides solid, front cutaway/translucent) ---- */
    const addWall = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      wall.position.set(x, y, z);
      wall.castShadow = false;
      wall.receiveShadow = true;
      scene.add(wall);
      return wall;
    };

    addWall(roomW + 0.3, WALL_H, 0.16, 0, WALL_H / 2, -roomD / 2 - 0.08); // back
    addWall(0.16, WALL_H, roomD + 0.3, -roomW / 2 - 0.08, WALL_H / 2, 0); // left
    addWall(0.16, WALL_H, roomD + 0.3, roomW / 2 + 0.08, WALL_H / 2, 0); // right

    const frontGlass = new THREE.Mesh(
      new THREE.BoxGeometry(roomW, WALL_H, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0xdfe7f2,
        transparent: true,
        opacity: 0.14,
        roughness: 0.2,
        depthWrite: false,
      })
    );
    frontGlass.position.set(0, WALL_H / 2, roomD / 2);
    scene.add(frontGlass);

    // Skirting boards
    const addSkirting = (w: number, d: number, x: number, z: number) => {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), wallTrimMat);
      skirt.position.set(x, 0.06, z);
      skirt.receiveShadow = true;
      scene.add(skirt);
    };
    addSkirting(roomW, 0.05, 0, -roomD / 2 + 0.05);
    addSkirting(0.05, roomD, -roomW / 2 + 0.05, 0);
    addSkirting(0.05, roomD, roomW / 2 - 0.05, 0);

    /* ---- Lighting ---- */
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8e0ea, 0.95));
    scene.add(new THREE.AmbientLight(0xffffff, 0.24));

    const sun = new THREE.DirectionalLight(0xfff6e8, 1.55);
    sun.position.set(roomW * 0.55, Math.max(9, roomD * 0.85), roomD * 0.55);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -roomW * 0.8;
    sun.shadow.camera.right = roomW * 0.8;
    sun.shadow.camera.top = roomD * 0.8;
    sun.shadow.camera.bottom = -roomD * 0.8;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = Math.max(40, roomD * 4);
    sun.shadow.bias = -0.0006;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0xdfe9ff, 0.45);
    fill.position.set(-roomW * 0.4, 5, -roomD * 0.4);
    scene.add(fill);

    /* ---- Whiteboard ---- */
    const wbCanvas = document.createElement('canvas');
    wbCanvas.width = 1024;
    wbCanvas.height = 512;
    const wbCtx = wbCanvas.getContext('2d')!;
    const wbTexture = new THREE.CanvasTexture(wbCanvas);
    wbTexture.colorSpace = THREE.SRGBColorSpace;
    wbTexture.anisotropy = maxAnisotropy;

    const wbFrame = new THREE.Mesh(
      new THREE.BoxGeometry(4.9, 1.92, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 })
    );
    wbFrame.position.set(0, 1.92, -roomD / 2 + 0.02);
    wbFrame.castShadow = true;
    scene.add(wbFrame);

    const wbBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(4.64, 1.66),
      new THREE.MeshBasicMaterial({ map: wbTexture, toneMapped: false })
    );
    wbBoard.position.set(0, 1.92, -roomD / 2 + 0.07);
    scene.add(wbBoard);

    const wbTray = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.06, 0.16), wallTrimMat);
    wbTray.position.set(0, 0.98, -roomD / 2 + 0.12);
    wbTray.castShadow = true;
    scene.add(wbTray);

    /* ---- Invigilator desk & chair ---- */
    const deskGroup = new THREE.Group();
    const deskZ = -roomD / 2 + 1.75;
    const deskX = -roomW * 0.2;
    deskGroup.position.set(deskX, 0, deskZ);
    scene.add(deskGroup);

    const addDeskBox = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      deskGroup.add(mesh);
      return mesh;
    };

    addDeskBox(2.3, 0.08, 0.95, woodMat, 0, 0.77, 0);
    addDeskBox(0.08, 0.74, 0.9, darkWoodMat, -1.05, 0.37, 0);
    addDeskBox(0.08, 0.74, 0.9, darkWoodMat, 1.05, 0.37, 0);
    addDeskBox(2.1, 0.5, 0.05, darkWoodMat, 0, 0.44, -0.42);
    addDeskBox(0.5, 0.02, 0.34, new THREE.MeshStandardMaterial({ color: 0xf1f5f9 }), 0.55, 0.82, 0.02);
    addDeskBox(0.6, 0.015, 0.42, new THREE.MeshStandardMaterial({ color: 0x1f2937 }), 0.55, 0.835, 0.02);

    const chair = new THREE.Group();
    chair.position.set(deskX, 0, deskZ + 0.95);
    scene.add(chair);
    const addChairBox = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), chairMat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      chair.add(mesh);
    };
    addChairBox(0.56, 0.08, 0.54, 0, 0.46, 0);
    addChairBox(0.56, 0.62, 0.07, 0, 0.78, -0.26);
    addChairBox(0.06, 0.46, 0.06, -0.22, 0.23, -0.2);
    addChairBox(0.06, 0.46, 0.06, 0.22, 0.23, -0.2);
    addChairBox(0.06, 0.46, 0.06, -0.22, 0.23, 0.2);
    addChairBox(0.06, 0.46, 0.06, 0.22, 0.23, 0.2);

    /* ---- Door assembly on the right wall ---- */
    const doorW = 1.55;
    const doorH = 2.3;
    const doorCenterZ = -roomD / 2 + FRONT_ZONE - 0.35;
    const wallX = roomW / 2;

    const framePostMat = darkWoodMat;
    const addFramePost = (z: number) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, doorH + 0.12, 0.14), framePostMat);
      post.position.set(wallX, (doorH + 0.12) / 2, z);
      post.castShadow = true;
      post.receiveShadow = true;
      scene.add(post);
    };
    addFramePost(doorCenterZ - doorW / 2 - 0.07);
    addFramePost(doorCenterZ + doorW / 2 + 0.07);

    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.16, doorW + 0.42),
      framePostMat
    );
    lintel.position.set(wallX, doorH + 0.1, doorCenterZ);
    lintel.castShadow = true;
    scene.add(lintel);

    const doorPivot = new THREE.Group();
    doorPivot.position.set(wallX - 0.02, 0, doorCenterZ + doorW / 2);
    scene.add(doorPivot);

    const panelMat = new THREE.MeshStandardMaterial({ color: 0xa77c52, roughness: 0.55 });
    const panelGroup = new THREE.Group();
    panelGroup.position.set(0, doorH / 2, -doorW / 2);
    doorPivot.add(panelGroup);

    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.07, doorH, doorW - 0.04), panelMat);
    doorPanel.castShadow = true;
    doorPanel.receiveShadow = true;
    doorPanel.userData = { kind: 'door' };
    panelGroup.add(doorPanel);

    // Panel insets for a more detailed door
    const insetMat = new THREE.MeshStandardMaterial({ color: 0x96703f, roughness: 0.62 });
    const addInset = (y: number, h: number) => {
      const inset = new THREE.Mesh(new THREE.BoxGeometry(0.012, h, doorW - 0.42), insetMat);
      inset.position.set(-0.042, y, 0);
      panelGroup.add(inset);
    };
    addInset(0.42, 0.72);
    addInset(-0.42, 0.72);

    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xb6bec8,
      roughness: 0.22,
      metalness: 0.92,
    });
    const handleRosette = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.05, 20),
      metalMat
    );
    handleRosette.rotation.z = Math.PI / 2;
    handleRosette.position.set(-0.07, 0.02, -doorW / 2 + 0.24);
    handleRosette.userData = { kind: 'door' };
    panelGroup.add(handleRosette);

    const handleLever = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.19), metalMat);
    handleLever.position.set(-0.1, 0.02, -doorW / 2 + 0.16);
    handleLever.userData = { kind: 'door' };
    panelGroup.add(handleLever);

    const handleGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 16), metalMat);
    handleGrip.rotation.x = Math.PI / 2;
    handleGrip.position.set(-0.1, 0.02, -doorW / 2 + 0.08);
    handleGrip.userData = { kind: 'door' };
    panelGroup.add(handleGrip);

    // Door chart (1024 x 1536) mounted on the inner face of the door
    const dcCanvas = document.createElement('canvas');
    dcCanvas.width = 1024;
    dcCanvas.height = 1536;
    const dcCtx = dcCanvas.getContext('2d')!;
    const dcTexture = new THREE.CanvasTexture(dcCanvas);
    dcTexture.colorSpace = THREE.SRGBColorSpace;
    dcTexture.anisotropy = maxAnisotropy;

    const dcFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 1.52, 1.04),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5 })
    );
    dcFrame.position.set(-0.055, 0, 0);
    panelGroup.add(dcFrame);

    const dcBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 1.47),
      new THREE.MeshBasicMaterial({ map: dcTexture, toneMapped: false })
    );
    dcBoard.position.set(-0.078, 0, 0);
    dcBoard.rotation.y = -Math.PI / 2;
    dcBoard.userData = { kind: 'chart' };
    panelGroup.add(dcBoard);

    // Small sign above the door
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 128;
    const signCtx = signCanvas.getContext('2d')!;
    signCtx.fillStyle = '#0f172a';
    roundRectPath(signCtx, 4, 4, 504, 120, 20);
    signCtx.fill();
    signCtx.fillStyle = '#ffffff';
    signCtx.textAlign = 'center';
    signCtx.textBaseline = 'middle';
    signCtx.font = `700 52px ${FONT_STACK}`;
    signCtx.fillText(`ROOM ${room.roomNumber}`, 256, 58);
    signCtx.font = `600 26px ${FONT_STACK}`;
    signCtx.fillStyle = '#94a3b8';
    signCtx.fillText(room.block.toUpperCase(), 256, 99);
    const signTexture = new THREE.CanvasTexture(signCanvas);
    signTexture.colorSpace = THREE.SRGBColorSpace;
    signTexture.anisotropy = maxAnisotropy;

    const doorSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.275),
      new THREE.MeshBasicMaterial({ map: signTexture, toneMapped: false })
    );
    doorSign.position.set(wallX - 0.1, doorH + 0.46, doorCenterZ);
    doorSign.rotation.y = -Math.PI / 2;
    scene.add(doorSign);

    /* ---- Benches, seats and nameplates ---- */
    const benchGroup = new THREE.Group();
    scene.add(benchGroup);

    const seatRefs = new Map<string, SeatRef>();
    const plateRefs = new Map<number, PlateRef>();
    const pickTargets: THREE.Object3D[] = [doorPanel, handleRosette, handleLever, handleGrip, dcBoard];

    const seatKey = (b: number, s: number) => `${b}:${s}`;
    const plateGeometry = new THREE.PlaneGeometry(1.34, 0.586);

    for (let b = 1; b <= Math.max(1, room.benches); b++) {
      const col = (b - 1) % cols;
      const row = Math.floor((b - 1) / cols);
      const g = new THREE.Group();
      g.position.set(benchX(col), 0, benchZ(row));
      benchGroup.add(g);

      const addBenchBox = (
        w: number,
        h: number,
        d: number,
        mat: THREE.Material,
        x: number,
        y: number,
        z: number
      ) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
        return mesh;
      };

      // Tabletop and steel frame
      addBenchBox(benchW, 0.06, BENCH_D, woodMat, 0, 0.75, 0);
      addBenchBox(benchW - 0.12, 0.5, 0.035, darkSteelMat, 0, 0.38, 0);
      const legX = benchW / 2 - 0.1;
      const legZ = BENCH_D / 2 - 0.08;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBenchBox(0.06, 0.72, 0.06, steelMat, sx * legX, 0.36, sz * legZ);
        }
      }
      addBenchBox(benchW - 0.16, 0.05, 0.05, steelMat, 0, 0.16, 0);

      // Divider between seats
      if (nSeats > 1) {
        addBenchBox(0.045, 0.36, BENCH_D * 0.82, wallTrimMat, 0, 0.96, 0);
      }

      // Per-seat cushion + desk mat
      for (let s = 1; s <= nSeats; s++) {
        const sx = (s - (nSeats + 1) / 2) * SEAT_W;

        const cushionMat = new THREE.MeshStandardMaterial({
          color: EMPTY_SEAT_HEX.base,
          roughness: 0.7,
        });
        const cushion = addBenchBox(SEAT_W - 0.15, 0.09, BENCH_D * 0.62, cushionMat, sx, 0.825, 0.03);
        cushion.userData = { kind: 'seat', benchIndex: b, seatIndex: s };

        const matMat = new THREE.MeshStandardMaterial({
          color: EMPTY_SEAT_HEX.soft,
          roughness: 0.85,
        });
        const deskSurface = addBenchBox(SEAT_W - 0.22, 0.02, 0.4, matMat, sx, 0.785, -0.12);
        deskSurface.userData = { kind: 'seat', benchIndex: b, seatIndex: s };

        pickTargets.push(cushion, deskSurface);
        seatRefs.set(seatKey(b, s), {
          benchIndex: b,
          seatIndex: s,
          cushion,
          cushionMat,
          matMat,
        });
      }

      // A vertical name board at the back edge of the bench, readable from the room overview.
      const plateCanvas = document.createElement('canvas');
      plateCanvas.width = 512;
      plateCanvas.height = 224;
      const plateCtx = plateCanvas.getContext('2d')!;
      const plateTexture = new THREE.CanvasTexture(plateCanvas);
      plateTexture.colorSpace = THREE.SRGBColorSpace;
      plateTexture.anisotropy = maxAnisotropy;

      const plate = new THREE.Mesh(
        plateGeometry,
        new THREE.MeshBasicMaterial({ map: plateTexture, toneMapped: false, side: THREE.DoubleSide })
      );
      plate.position.set(0, 1.12, BENCH_D / 2 - 0.01);
      g.add(plate);

      const postMat = darkSteelMat;
      for (const sx of [-0.55, 0.55]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.03), postMat);
        post.position.set(sx, 0.9, BENCH_D / 2 - 0.03);
        post.castShadow = true;
        g.add(post);
      }

      plateRefs.set(b, { canvas: plateCanvas, ctx: plateCtx, texture: plateTexture });
    }

    /* ---- Highlights ---- */
    const ringGeo = new THREE.RingGeometry(0.4, 0.5, 40);
    const selectedRingMat = new THREE.MeshBasicMaterial({
      color: 0x4f46e5,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const matchedRingMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const highlightGroup = new THREE.Group();
    scene.add(highlightGroup);
    let selectedRingMesh: THREE.Mesh | null = null;

    const hoverRing = new THREE.Mesh(ringGeo, hoverRingMat);
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.visible = false;
    scene.add(hoverRing);

    /* ---- Camera & controls ---- */
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minPolarAngle = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 1.6;
    controls.maxDistance = Math.max(roomW, roomD) * 2.4;
    controls.zoomSpeed = 0.75;
    controls.panSpeed = 0.7;

    const presets: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
      overview: {
        pos: new THREE.Vector3(roomW * 0.62, Math.max(6.4, roomD * 0.62), roomD * 0.72),
        target: new THREE.Vector3(0, 0.45, -roomD * 0.06),
      },
      top: {
        pos: new THREE.Vector3(0, Math.max(roomW, roomD) * 1.18, 0.02),
        target: new THREE.Vector3(0, 0, -roomD * 0.02),
      },
      invigilator: {
        pos: new THREE.Vector3(deskX, 1.72, -roomD / 2 + 0.85),
        target: new THREE.Vector3(0, 0.75, roomD * 0.16),
      },
      door: {
        pos: new THREE.Vector3(wallX - 2.65, 1.38, doorCenterZ + 0.42),
        target: new THREE.Vector3(wallX - 0.12, 1.18, doorCenterZ),
      },
    };

    camera.position.copy(presets.overview.pos);
    controls.target.copy(presets.overview.target);
    controls.update();

    let tween: {
      fromPos: THREE.Vector3;
      toPos: THREE.Vector3;
      fromTarget: THREE.Vector3;
      toTarget: THREE.Vector3;
      start: number;
      duration: number;
    } | null = null;

    function flyTo(pos: THREE.Vector3, target: THREE.Vector3, duration = 750) {
      tween = {
        fromPos: camera.position.clone(),
        toPos: pos.clone(),
        fromTarget: controls.target.clone(),
        toTarget: target.clone(),
        start: performance.now(),
        duration,
      };
      controls.enabled = false;
    }

    function setPreset(preset: CameraPreset, animate = true) {
      const p = presets[preset];
      if (animate) {
        flyTo(p.pos, p.target, preset === 'door' ? 900 : 750);
      } else {
        camera.position.copy(p.pos);
        controls.target.copy(p.target);
        controls.update();
      }
      if (preset === 'door') {
        // Make sure the chart faces the camera when inspecting it.
        doorTargetAngle = 0;
      }
      setView(preset);
    }

    /* ---- Door animation state ---- */
    let doorAngle = 0;
    let doorTargetAngle = 0;

    /* ---- Live data maps ---- */
    const assignmentIdBySeat = new Map<string, string>();
    const seatKeyByAssignment = new Map<string, string>();

    function buildPlateSeats(
      bench: BenchGroup,
      map: Map<string, Student>,
      classes: string[]
    ): PlateSeat[] {
      return bench.seats
        .slice()
        .sort((a, b) => a.seatIndex - b.seatIndex)
        .map((seat) => {
          const label = getSeatPositionName(seat.seatIndex, room.seatsPerBench);
          const stu = seat.studentId ? map.get(seat.studentId) : null;
          if (!stu) {
            return {
              label,
              occupied: false,
              symbol: '',
              name: '',
              className: '',
              ...EMPTY_SEAT_HEX,
            };
          }
          const c = getClassHexColor(stu.className, classes);
          return {
            label,
            occupied: true,
            symbol: (stu.symbolNumber ?? '').trim() || stu.rollNumber,
            name: stu.name,
            className: stu.className + (stu.section ? ` · ${stu.section}` : ''),
            ...c,
          };
        });
    }

    function updateContent(data: ContentData) {
      assignmentIdBySeat.clear();
      seatKeyByAssignment.clear();

      const benchByIndex = new Map<number, BenchGroup>();
      for (const bench of data.benches) benchByIndex.set(bench.benchIndex, bench);

      // Colors
      for (const [key, ref] of seatRefs) {
        const bench = benchByIndex.get(ref.benchIndex);
        const seat = bench?.seats.find((s) => s.seatIndex === ref.seatIndex);
        if (seat) {
          assignmentIdBySeat.set(key, seat.id);
          seatKeyByAssignment.set(seat.id, key);
        }
        const stu = seat?.studentId ? data.studentMap.get(seat.studentId) : null;
        const color = stu ? getClassHexColor(stu.className, data.allClasses) : EMPTY_SEAT_HEX;
        ref.cushionMat.color.set(color.base);
        ref.matMat.color.set(color.soft);
      }

      // Bench nameplates
      for (const [benchIndex, plate] of plateRefs) {
        const bench = benchByIndex.get(benchIndex);
        const seats = bench ? buildPlateSeats(bench, data.studentMap, data.allClasses) : [];
        drawBenchPlate(plate.ctx, plate.canvas.width, plate.canvas.height, benchIndex, seats);
        plate.texture.needsUpdate = true;
      }

      // Live tally + door chart
      let seatedCount = 0;
      for (const bench of data.benches) {
        seatedCount += bench.seats.filter((s) => s.studentId !== null).length;
      }

      const legendEntries: LegendEntry[] = data.allClasses.slice(0, 7).map((cls) => ({
        label: cls,
        ...getClassHexColor(cls, data.allClasses),
      }));

      drawWhiteboard(wbCtx, wbCanvas.width, wbCanvas.height, {
        school: data.meta.institutionName || 'Examination Hall',
        examTitle: data.meta.examTitle || 'Examination',
        roomLabel: `${room.block} • ${room.roomNumber} (${room.floor})`,
        date: data.meta.examDateAD,
        shift: data.meta.shiftTime,
        seated: seatedCount,
        capacity: getRoomCapacity(room),
        legend: legendEntries,
      });
      wbTexture.needsUpdate = true;

      drawDoorChart(dcCtx, dcCanvas.width, dcCanvas.height, {
        school: data.meta.institutionName || 'Examination Hall',
        examTitle: data.meta.examTitle || 'Examination',
        roomLabel: `${room.block} • ${room.roomNumber} (${room.floor})`,
        date: data.meta.examDateAD,
        shift: data.meta.shiftTime,
        seated: seatedCount,
        capacity: getRoomCapacity(room),
        legend: legendEntries,
        benches: data.benches.map((bench) => ({
          benchIndex: bench.benchIndex,
          seats: buildPlateSeats(bench, data.studentMap, data.allClasses),
        })),
      });
      dcTexture.needsUpdate = true;
    }

    function updateHighlights(selectedId: string | null, matched: Set<string>) {
      highlightGroup.clear();
      selectedRingMesh = null;

      const placeRing = (assignmentId: string, mat: THREE.Material) => {
        const key = seatKeyByAssignment.get(assignmentId);
        if (!key) return null;
        const ref = seatRefs.get(key);
        if (!ref) return null;
        const ring = new THREE.Mesh(ringGeo, mat);
        ring.rotation.x = -Math.PI / 2;
        ref.cushion.getWorldPosition(ring.position);
        ring.position.y += 0.075;
        highlightGroup.add(ring);
        return ring;
      };

      if (selectedId) {
        selectedRingMesh = placeRing(selectedId, selectedRingMat);
      }
      for (const id of matched) {
        placeRing(id, matchedRingMat);
      }
    }

    function focusSeat(assignmentId: string) {
      const key = seatKeyByAssignment.get(assignmentId);
      if (!key) return;
      const ref = seatRefs.get(key);
      if (!ref) return;
      const p = new THREE.Vector3();
      ref.cushion.getWorldPosition(p);
      const dist = Math.max(2.8, benchW * 1.5);
      flyTo(
        new THREE.Vector3(p.x + dist * 0.55, p.y + 2.1, p.z + dist * 0.72),
        new THREE.Vector3(p.x, p.y + 0.25, p.z),
        800
      );
      setView('overview');
    }

    // Temporary debug helper (removed after verification).
    (window as unknown as Record<string, unknown>).__room3dProject = (b: number, s: number) => {
      const ref = seatRefs.get(seatKey(b, s));
      if (!ref) return null;
      const v = new THREE.Vector3();
      ref.cushion.getWorldPosition(v);
      v.project(camera);
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        x: rect.left + ((v.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - v.y) / 2) * rect.height,
      };
    };
    (window as unknown as Record<string, unknown>).__room3dMesh = (kind: string) => {
      const target = pickTargets.find((o) => (o.userData as { kind?: string }).kind === kind);
      if (!target) return null;
      const v = new THREE.Vector3();
      target.getWorldPosition(v);
      v.project(camera);
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        x: rect.left + ((v.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - v.y) / 2) * rect.height,
      };
    };
    (window as unknown as Record<string, unknown>).__room3dPick = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      return raycaster
        .intersectObjects(pickTargets, false)
        .map((h) => ({
          kind: h.object.userData.kind,
          b: h.object.userData.benchIndex,
          s: h.object.userData.seatIndex,
          d: Number(h.distance.toFixed(2)),
        }));
    };

    apiRef.current = { updateContent, updateHighlights, focusSeat, setPreset };
    updateContent({ benches, studentMap, allClasses, meta });
    updateHighlights(selectedSeatId, matchedSeatIds);

    /* ---- Pointer interaction ---- */
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let hoveredSeatKey: string | null = null;

    function pick(event: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(pickTargets, false);
    }

    function seatKeyFromMesh(obj: THREE.Object3D): string | null {
      const { kind, benchIndex, seatIndex } = obj.userData as {
        kind?: string;
        benchIndex?: number;
        seatIndex?: number;
      };
      if (kind !== 'seat' || !benchIndex || !seatIndex) return null;
      return seatKey(benchIndex, seatIndex);
    }

    const onPointerMove = (event: PointerEvent) => {
      const hits = pick(event);
      const seatHit = hits.find((h) => seatKeyFromMesh(h.object));
      const key = seatHit ? seatKeyFromMesh(seatHit.object) : null;

      if (key && key !== hoveredSeatKey) {
        hoveredSeatKey = key;
        const ref = seatRefs.get(key);
        if (ref) {
          ref.cushion.getWorldPosition(hoverRing.position);
          hoverRing.position.y += 0.09;
          hoverRing.visible = true;
        }
        renderer.domElement.style.cursor = 'pointer';
      } else if (!key && hoveredSeatKey) {
        hoveredSeatKey = null;
        hoverRing.visible = false;
      }

      if (!key) {
        const other = hits[0]?.object.userData?.kind;
        renderer.domElement.style.cursor =
          other === 'door' || other === 'chart' ? 'pointer' : 'grab';
      }
    };

    const onPointerLeave = () => {
      hoveredSeatKey = null;
      hoverRing.visible = false;
      renderer.domElement.style.cursor = 'grab';
    };

    const onPointerDown = (event: PointerEvent) => {
      downX = event.clientX;
      downY = event.clientY;
    };

    const onPointerUp = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return;
      const hits = pick(event);
      if (typeof window !== 'undefined' && (window as unknown as { __room3dDebug?: boolean }).__room3dDebug) {
        // eslint-disable-next-line no-console
        console.info('[room3d] click', hits.length, hits[0]?.object?.userData, pointer.x.toFixed(3), pointer.y.toFixed(3));
      }
      if (hits.length === 0) return;
      const first = hits[0].object;
      const kind = (first.userData as { kind?: string }).kind;

      if (kind === 'chart') {
        setPreset('door');
        return;
      }
      if (kind === 'door') {
        doorTargetAngle = doorTargetAngle > 0.05 ? 0 : THREE.MathUtils.degToRad(75);
        return;
      }

      const key = seatKeyFromMesh(first);
      if (!key) return;
      const assignmentId = assignmentIdBySeat.get(key);
      if (assignmentId) onSeatClickRef.current(assignmentId);
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.style.cursor = 'grab';

    /* ---- Resize ---- */
    const resize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    /* ---- Render loop ---- */
    let rafId = 0;
    let disposed = false;
    let lastTime = performance.now();

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (tween) {
        const t = Math.min(1, (now - tween.start) / tween.duration);
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
        controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e);
        if (t >= 1) {
          tween = null;
          controls.enabled = true;
        }
      }

      doorAngle = THREE.MathUtils.damp(doorAngle, doorTargetAngle, 7, dt);
      doorPivot.rotation.y = doorAngle;

      if (selectedRingMesh) {
        const pulse = 1 + Math.sin(now / 320) * 0.07;
        selectedRingMesh.scale.setScalar(pulse);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    /* ---- Cleanup ---- */
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();

      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.geometry?.dispose();
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const material of materials) {
          if (!material) continue;
          const record = material as unknown as Record<string, unknown>;
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
            const texture = record[key];
            if (texture instanceof THREE.Texture) texture.dispose();
          }
          material.dispose();
        }
      });

      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      apiRef.current = null;
    };
    // Scene is rebuilt only when the room layout changes; live data flows
    // through the content/highlight effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, room.benches, room.columns, room.seatsPerBench, room.block, room.roomNumber, room.floor]);

  /* ---------------- Live data updates ---------------- */
  useEffect(() => {
    apiRef.current?.updateContent({ benches, studentMap, allClasses, meta });
  }, [benches, studentMap, allClasses, meta]);

  useEffect(() => {
    apiRef.current?.updateHighlights(selectedSeatId, matchedSeatIds);
  }, [selectedSeatId, matchedSeatIds]);

  useEffect(() => {
    if (focusSeatId) apiRef.current?.focusSeat(focusSeatId);
  }, [focusSeatId]);

  const handlePreset = (preset: CameraPreset) => {
    apiRef.current?.setPreset(preset);
    setView(preset);
  };

  return (
    <div className="relative h-[560px] w-full overflow-hidden rounded-xl border bg-gradient-to-b from-slate-100 via-slate-200 to-slate-300 sm:h-[640px]">
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-medium text-slate-500">
        Preparing 3D room…
      </div>
      <div ref={mountRef} className="absolute inset-0" />

      {/* Camera preset toolbar */}
      <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-1 rounded-xl border border-white/70 bg-white/85 p-1 shadow-sm backdrop-blur">
        {PRESETS.map((preset) => {
          const Icon = preset.icon;
          const active = view === preset.key;
          return (
            <Button
              key={preset.key}
              type="button"
              size="sm"
              variant={active ? 'default' : 'ghost'}
              className="h-7 gap-1 px-2 text-[11px] font-semibold"
              onClick={() => handlePreset(preset.key)}
              aria-pressed={active}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{preset.label}</span>
              <span className="sm:hidden">{preset.short}</span>
            </Button>
          );
        })}
      </div>

      {/* Room + capacity chip */}
      <div className="absolute right-3 top-3 z-10 rounded-lg border border-white/70 bg-white/85 px-3 py-1.5 text-right shadow-sm backdrop-blur">
        <p className="text-xs font-bold leading-tight text-slate-900">
          {room.block} • {room.roomNumber}
        </p>
        <p className="text-[10px] font-medium text-slate-500">
          {room.floor} · {seated} / {capacity} seated
        </p>
      </div>

      {/* Class legend */}
      {legend.length > 0 && (
        <div className="absolute bottom-3 right-3 z-10 flex max-w-[60%] flex-wrap justify-end gap-1.5 rounded-lg border border-white/70 bg-white/85 px-2.5 py-1.5 shadow-sm backdrop-blur">
          {legend.map((entry) => (
            <span
              key={entry.label}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.base }}
              />
              {entry.label}
            </span>
          ))}
        </div>
      )}

      {/* Interaction hint */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-[46%] rounded-lg border border-white/70 bg-white/80 px-2.5 py-1.5 text-[10px] font-medium leading-snug text-slate-600 shadow-sm backdrop-blur">
        Drag to orbit · Scroll to zoom · Click two seats to swap · Click the door or its chart
      </div>

      {/* Door chart close-up actions */}
      {view === 'door' && (
        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border bg-white/95 px-3 py-2 shadow-lg backdrop-blur">
          <span className="text-xs font-bold text-slate-800">Door Chart Close-Up</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            onClick={() => handlePreset('overview')}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1" />
            Overview
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-7 px-2 text-[11px]"
            onClick={onPrintRoom}
          >
            <Printer className="h-3.5 w-3.5 mr-1" />
            Print This Room
          </Button>
        </div>
      )}
    </div>
  );
}
