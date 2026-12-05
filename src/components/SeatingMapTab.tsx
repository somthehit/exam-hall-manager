'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowLeftRight,
  Boxes,
  LayoutGrid,
  Printer,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { ExamMeta, Room, SeatAssignment, Student } from '@/types/exam';
import {
  formatBenchSeatLabel,
  getRoomCapacity,
  sortRoomsDeterministically,
} from '@/lib/seatingEngine';
import { buildBenches, RoomChart } from '@/components/RoomChart';
import { toast } from 'sonner';

// Three.js touches window/document, so load the 3D room only in the browser.
const Room3DView = dynamic(
  () => import('@/components/Room3DView').then((mod) => mod.Room3DView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[560px] w-full items-center justify-center rounded-xl border bg-muted/30 text-sm text-muted-foreground sm:h-[640px]">
        Loading interactive 3D room…
      </div>
    ),
  }
);

interface SeatingMapTabProps {
  rooms: Room[];
  students: Student[];
  assignments: SeatAssignment[];
  meta: ExamMeta;
  onSwapSeats: (seatIdA: string, seatIdB: string) => void;
  onRunQuickArrange: () => void;
}

export function SeatingMapTab({
  rooms,
  students,
  assignments,
  meta,
  onSwapSeats,
  onRunQuickArrange,
}: SeatingMapTabProps) {
  const activeRooms = useMemo(
    () => sortRoomsDeterministically(rooms.filter((r) => r.isActive)),
    [rooms]
  );

  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    activeRooms[0]?.id ?? ''
  );
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [finderQuery, setFinderQuery] = useState('');
  const [printScope, setPrintScope] = useState<'current' | 'all' | null>(null);
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');

  // Ensure selectedRoomId stays valid
  const currentRoom = useMemo(() => {
    return activeRooms.find((r) => r.id === selectedRoomId) ?? activeRooms[0] ?? null;
  }, [activeRooms, selectedRoomId]);

  const studentMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );

  const allClasses = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.className))).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [students]);

  // Finder matches across all rooms
  const finderMatches = useMemo(() => {
    const q = finderQuery.trim().toLowerCase();
    if (!q) return [];
    const matches: { assignment: SeatAssignment; student: Student; room: Room }[] = [];
    const roomMap = new Map(activeRooms.map((r) => [r.id, r]));

    for (const a of assignments) {
      if (!a.studentId) continue;
      const stu = studentMap.get(a.studentId);
      const room = roomMap.get(a.roomId);
      if (!stu || !room) continue;
      if (
        stu.rollNumber.toLowerCase().includes(q) ||
        (stu.symbolNumber ?? '').toLowerCase().includes(q) ||
        stu.name.toLowerCase().includes(q)
      ) {
        matches.push({ assignment: a, student: stu, room });
      }
    }
    return matches;
  }, [finderQuery, assignments, studentMap, activeRooms]);

  const matchedSeatIds = useMemo(
    () => new Set(finderMatches.map((m) => m.assignment.id)),
    [finderMatches]
  );

  // First search hit inside the selected room — the 3D camera flies to it.
  const focusSeatId = useMemo(() => {
    if (!currentRoom) return null;
    const hit = finderMatches.find((m) => m.room.id === currentRoom.id);
    return hit?.assignment.id ?? null;
  }, [finderMatches, currentRoom]);

  const roomAssignments = useMemo(() => {
    if (!currentRoom) return [];
    return assignments.filter((a) => a.roomId === currentRoom.id);
  }, [assignments, currentRoom]);

  const benches = useMemo(
    () => (currentRoom ? buildBenches(currentRoom, roomAssignments) : []),
    [currentRoom, roomAssignments]
  );

  // Every room that actually has students — used by "Print All Rooms".
  const roomsWithSeats = useMemo(() => {
    const roomIds = new Set(
      assignments.filter((a) => a.studentId !== null).map((a) => a.roomId)
    );
    return activeRooms.filter((r) => roomIds.has(r.id));
  }, [activeRooms, assignments]);

  // Trigger the browser print dialog once the print layout has rendered.
  React.useEffect(() => {
    if (!printScope) return;
    const reset = () => setPrintScope(null);
    window.addEventListener('afterprint', reset);
    const timer = window.setTimeout(() => window.print(), 60);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', reset);
    };
  }, [printScope]);

  const handleSeatClick = (seatId: string) => {
    if (!selectedSeatId) {
      setSelectedSeatId(seatId);
      return;
    }
    if (selectedSeatId === seatId) {
      setSelectedSeatId(null);
      return;
    }
    onSwapSeats(selectedSeatId, seatId);
    setSelectedSeatId(null);
    toast.success('Swapped seats successfully.');
  };

  if (activeRooms.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          No active rooms configured. Add rooms in the Rooms tab first.
        </CardContent>
      </Card>
    );
  }

  if (assignments.length === 0) {
    return (
      <Card>
        <CardContent className="py-14 text-center space-y-4">
          <LayoutGrid className="h-10 w-10 mx-auto text-muted-foreground/60" />
          <div className="space-y-1">
            <h3 className="font-semibold text-base">No Seating Plan Generated Yet</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Run Auto-Arrange to place students across Block A &amp; Block B benches, then inspect or swap seats here.
            </p>
          </div>
          <Button onClick={onRunQuickArrange} disabled={students.length === 0}>
            <Sparkles className="h-4 w-4 mr-1.5" />
            Run Auto-Arrange Now
          </Button>
        </CardContent>
      </Card>
    );
  }

  const selectedSeatObj = selectedSeatId
    ? assignments.find((a) => a.id === selectedSeatId)
    : null;
  const selectedStudentObj = selectedSeatObj?.studentId
    ? studentMap.get(selectedSeatObj.studentId)
    : null;

  return (
    <div className="space-y-4">
      {/* Controls & Roll/Name Finder */}
      <Card className="print:border-0 print:shadow-none">
        <CardHeader className="pb-3 print:hidden">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <LayoutGrid className="h-4 w-4 text-primary" />
                Visual Seating Map
              </CardTitle>
              <CardDescription>
                Click any two seats (even across rooms) to swap students — in the flat chart or the
                interactive 3D room.
              </CardDescription>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={finderQuery}
                  onChange={(e) => setFinderQuery(e.target.value)}
                  placeholder="Find Symbol No, Roll No or Name..."
                  className="pl-9 pr-8 h-9"
                />
                {finderQuery && (
                  <button
                    type="button"
                    onClick={() => setFinderQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <Select
                value={currentRoom?.id ?? ''}
                onValueChange={(id) => {
                  if (id) setSelectedRoomId(id);
                }}
              >
                <SelectTrigger className="w-full sm:w-[230px] h-9">
                  <span className="flex flex-1 items-center text-left line-clamp-1">
                    {currentRoom
                      ? `${currentRoom.block} • ${currentRoom.roomNumber} (${roomAssignments.filter((a) => a.studentId !== null).length}/${getRoomCapacity(currentRoom)})`
                      : 'Select Room'}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {activeRooms.map((r) => {
                    const count = assignments.filter(
                      (a) => a.roomId === r.id && a.studentId !== null
                    ).length;
                    return (
                      <SelectItem key={r.id} value={r.id}>
                        {r.block} • {r.roomNumber} ({count}/{getRoomCapacity(r)})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>

              <div className="inline-flex h-9 items-center rounded-lg border bg-muted/50 p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === '2d' ? 'default' : 'ghost'}
                  className="h-8 px-2.5 text-xs"
                  onClick={() => setViewMode('2d')}
                  aria-pressed={viewMode === '2d'}
                >
                  <LayoutGrid className="h-3.5 w-3.5 mr-1.5" />
                  2D Map
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === '3d' ? 'default' : 'ghost'}
                  className="h-8 px-2.5 text-xs"
                  onClick={() => setViewMode('3d')}
                  aria-pressed={viewMode === '3d'}
                >
                  <Boxes className="h-3.5 w-3.5 mr-1.5" />
                  3D Room
                </Button>
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={() => setPrintScope('current')}
                  disabled={!currentRoom}
                >
                  <Printer className="h-4 w-4 mr-1.5" />
                  Print This Room
                </Button>
                <Button
                  size="sm"
                  className="h-9"
                  onClick={() => setPrintScope('all')}
                  disabled={roomsWithSeats.length === 0}
                >
                  <Printer className="h-4 w-4 mr-1.5" />
                  Print All Rooms
                </Button>
              </div>
            </div>
          </div>

          {/* Finder quick jump results */}
          {finderQuery.trim() && (
            <div className="mt-3 pt-3 border-t">
              {finderMatches.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No seated student found matching &ldquo;{finderQuery}&rdquo;.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="text-xs font-medium text-muted-foreground">
                    Found ({finderMatches.length}):
                  </span>
                  {finderMatches.slice(0, 8).map((m) => (
                    <Button
                      key={m.assignment.id}
                      variant={m.room.id === currentRoom?.id ? 'default' : 'outline'}
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => setSelectedRoomId(m.room.id)}
                    >
                      {m.student.rollNumber} ({m.student.name}) → {m.room.roomNumber}{' '}
                      {formatBenchSeatLabel(
                        m.assignment.benchIndex,
                        m.assignment.seatIndex,
                        m.room.seatsPerBench
                      )}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Swap status banner */}
          {selectedSeatId && (
            <div className="mt-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-primary shrink-0" />
                <span>
                  Selected{' '}
                  <strong>
                    {selectedStudentObj
                      ? `${selectedStudentObj.rollNumber} (${selectedStudentObj.name})`
                      : 'Empty Seat'}
                  </strong>{' '}
                  — now click any destination seat to swap.
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => setSelectedSeatId(null)}
              >
                Cancel
              </Button>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4 print:space-y-0 print:p-0">
          {currentRoom && printScope !== 'all' && (
            <div className={viewMode === '3d' ? 'hidden print:block' : ''}>
              <RoomChart
                room={currentRoom}
                benches={benches}
                studentMap={studentMap}
                allClasses={allClasses}
                meta={meta}
                selectedSeatId={selectedSeatId}
                matchedSeatIds={matchedSeatIds}
                onSeatClick={handleSeatClick}
              />
            </div>
          )}

          {/* Interactive Three.js room — shares the exact same selection state as 2D */}
          {currentRoom && viewMode === '3d' && (
            <div className="print:hidden">
              <Room3DView
                key={currentRoom.id}
                room={currentRoom}
                benches={benches}
                studentMap={studentMap}
                allClasses={allClasses}
                meta={meta}
                selectedSeatId={selectedSeatId}
                matchedSeatIds={matchedSeatIds}
                focusSeatId={focusSeatId}
                onSeatClick={handleSeatClick}
                onPrintRoom={() => setPrintScope('current')}
              />
            </div>
          )}

          {/* Print-only: one chart per room with students, each on its own page */}
          {printScope === 'all' && (
            <div className="hidden print:block">
              {roomsWithSeats.map((room, idx) => (
                <RoomChart
                  key={room.id}
                  room={room}
                  benches={buildBenches(room, assignments)}
                  studentMap={studentMap}
                  allClasses={allClasses}
                  meta={meta}
                  printPageBreak={idx < roomsWithSeats.length - 1}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
