'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ExamMeta, Room, SeatAssignment, Student } from '@/types/exam';
import {
  getClassColor,
  getRoomCapacity,
  getSeatPositionName,
} from '@/lib/seatingEngine';

export interface BenchGroup {
  benchIndex: number;
  seats: SeatAssignment[];
}

/** Groups one room's seat assignments into bench groups in seat order. */
export function buildBenches(room: Room, assignments: SeatAssignment[]): BenchGroup[] {
  const map = new Map<number, SeatAssignment[]>();
  for (let b = 1; b <= room.benches; b++) map.set(b, []);
  for (const a of assignments) {
    if (a.roomId !== room.id) continue;
    const list = map.get(a.benchIndex);
    if (list) list.push(a);
  }
  return Array.from(map.entries()).map(([benchIndex, seats]) => ({
    benchIndex,
    seats: seats.sort((x, y) => x.seatIndex - y.seatIndex),
  }));
}

export interface RoomChartProps {
  room: Room;
  benches: BenchGroup[];
  studentMap: Map<string, Student>;
  allClasses: string[];
  meta: ExamMeta;
  selectedSeatId?: string | null;
  matchedSeatIds?: Set<string>;
  onSeatClick?: (seatId: string) => void;
  printPageBreak?: boolean;
  /** When true, the printed header and chart are always visible (used in print previews). */
  alwaysShowHeader?: boolean;
}

/**
 * One room's seating chart — front desk banner, class legend and bench cards.
 * Rendered interactively on screen, in the Seating Map tab and in print previews.
 */
export function RoomChart({
  room,
  benches,
  studentMap,
  allClasses,
  meta,
  selectedSeatId,
  matchedSeatIds,
  onSeatClick,
  printPageBreak = false,
  alwaysShowHeader = false,
}: RoomChartProps) {
  const seatedCount = benches.reduce(
    (sum, b) => sum + b.seats.filter((s) => s.studentId !== null).length,
    0
  );
  const capacity = getRoomCapacity(room);

  return (
    <section className={printPageBreak ? 'print:break-after-page' : ''}>
      {/* Chart header — on screen only when used as a print preview */}
      <div
        className={`${
          alwaysShowHeader ? 'block' : 'hidden print:block'
        } border-b-2 border-black pb-3 mb-4 text-center text-black`}
      >
        <h2 className="text-lg font-bold uppercase tracking-wide">
          {meta.institutionName || 'Examination Hall Management'}
        </h2>
        <p className="text-sm font-semibold mt-0.5">
          {meta.examTitle || 'Examination'} — Room Seating Chart
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs">
          <span>
            <strong>Block:</strong> {room.block}
          </span>
          <span>
            <strong>Room:</strong> {room.roomNumber} ({room.floor})
          </span>
          {(meta.examDateAD || meta.examDateBS) && (
            <span>
              <strong>Date:</strong> {meta.examDateAD}
              {meta.examDateBS ? ` (${meta.examDateBS})` : ''}
            </span>
          )}
          {meta.shiftTime && (
            <span>
              <strong>Shift:</strong> {meta.shiftTime}
            </span>
          )}
          <span>
            <strong>Seated:</strong> {seatedCount} / {capacity}
          </span>
        </div>
      </div>

      {/* Classroom Front / Invigilator Desk Indicator */}
      <div className="rounded-md bg-muted/70 border py-2 text-center text-xs font-semibold tracking-wider uppercase text-muted-foreground print:bg-white print:border-black print:text-black">
        Whiteboard / Invigilator Desk — {room.block} • Room {room.roomNumber} ({room.floor})
      </div>

      {/* Class Color Legend */}
      {allClasses.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs print:gap-3 print:text-black">
          <span className="text-muted-foreground font-medium print:text-black">Legend:</span>
          {allClasses.map((cls) => {
            const c = getClassColor(cls, allClasses);
            return (
              <Badge key={cls} variant="outline" className={c.badge}>
                <span className={`h-2 w-2 rounded-full ${c.dot} mr-1.5`} />
                {cls}
              </Badge>
            );
          })}
        </div>
      )}

      {/* Bench Grid */}
      <div
        className="mt-3 grid gap-3 print:gap-2"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, room.columns)}, minmax(0, 1fr))`,
        }}
      >
        {benches.map(({ benchIndex, seats }) => {
          const benchClasses = seats
            .map((s) => (s.studentId ? studentMap.get(s.studentId)?.className : null))
            .filter((c): c is string => Boolean(c));
          const hasSameClassNeighbor =
            benchClasses.length >= 2 && new Set(benchClasses).size < benchClasses.length;

          return (
            <div
              key={benchIndex}
              className={`rounded-xl border p-2.5 bg-card shadow-xs print:break-inside-avoid print:bg-white print:shadow-none ${
                hasSameClassNeighbor ? 'border-amber-400 ring-1 ring-amber-300/60' : ''
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-muted-foreground print:text-black">
                  Bench {benchIndex}
                </span>
                {hasSameClassNeighbor && (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 print:text-black"
                    title="Same-class students sitting on the same bench"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Same Class
                  </span>
                )}
              </div>

              <div
                className="grid gap-2"
                style={{
                  gridTemplateColumns: `repeat(${room.seatsPerBench}, minmax(0, 1fr))`,
                }}
              >
                {seats.map((seat) => {
                  const stu = seat.studentId ? studentMap.get(seat.studentId) : null;
                  const isSelected = selectedSeatId === seat.id;
                  const isMatched = matchedSeatIds?.has(seat.id) ?? false;
                  const color = stu ? getClassColor(stu.className, allClasses) : null;

                  return (
                    <button
                      key={seat.id}
                      type="button"
                      onClick={onSeatClick ? () => onSeatClick(seat.id) : undefined}
                      className={`text-left rounded-lg border p-2 transition-all min-h-[84px] flex flex-col justify-between print:min-h-[84px] print:break-inside-avoid ${
                        onSeatClick ? 'cursor-pointer' : 'cursor-default'
                      } ${
                        stu && color
                          ? `${color.bg} ${color.border} ${color.text}`
                          : 'bg-muted/30 border-dashed border-muted-foreground/30 text-muted-foreground'
                      } ${
                        isSelected
                          ? 'ring-2 ring-primary ring-offset-1 scale-[1.02]'
                          : onSeatClick
                          ? 'hover:brightness-95'
                          : ''
                      } ${isMatched ? 'ring-2 ring-rose-500 ring-offset-1' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span className="text-[9px] font-mono uppercase tracking-wide opacity-60 shrink-0">
                          {getSeatPositionName(seat.seatIndex, room.seatsPerBench)}
                        </span>
                        {stu && color && (
                          <span
                            className={`shrink-0 max-w-[72%] truncate rounded-full border px-1.5 py-0.5 text-[8px] font-semibold leading-none ${color.badge}`}
                            title={`${stu.className}${stu.section ? ` • Section ${stu.section}` : ''}`}
                          >
                            {stu.className}
                            {stu.section ? ` • Sec ${stu.section}` : ''}
                          </span>
                        )}
                      </div>
                      {stu ? (
                        <div className="mt-1 min-w-0 w-full">
                          <div
                            className="text-sm font-semibold truncate leading-tight text-slate-900"
                            title={stu.name}
                          >
                            {stu.name}
                          </div>
                          <div
                            className="mt-0.5 font-mono text-[10px] font-semibold leading-tight text-slate-800 truncate"
                            title={`Roll No: ${stu.rollNumber}`}
                          >
                            Roll No: {stu.rollNumber}
                          </div>
                          <div
                            className="font-mono text-[9px] leading-tight text-slate-500 truncate"
                            title={stu.symbolNumber ? `Symbol No: ${stu.symbolNumber}` : undefined}
                          >
                            {stu.symbolNumber ? `Sym: ${stu.symbolNumber}` : '\u00A0'}
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] italic text-center my-auto">Empty</div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
