'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  LayoutGrid,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Room, SeatAssignment, Student } from '@/types/exam';
import {
  formatBenchSeatLabel,
  getClassColor,
  getRoomCapacity,
  getSeatPositionName,
  sortRoomsDeterministically,
} from '@/lib/seatingEngine';
import { toast } from 'sonner';

interface SeatingMapTabProps {
  rooms: Room[];
  students: Student[];
  assignments: SeatAssignment[];
  onSwapSeats: (seatIdA: string, seatIdB: string) => void;
  onRunQuickArrange: () => void;
}

export function SeatingMapTab({
  rooms,
  students,
  assignments,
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

  const roomAssignments = useMemo(() => {
    if (!currentRoom) return [];
    return assignments.filter((a) => a.roomId === currentRoom.id);
  }, [assignments, currentRoom]);

  // Group roomAssignments by benchIndex
  const benches = useMemo(() => {
    if (!currentRoom) return [];
    const map = new Map<number, SeatAssignment[]>();
    for (let b = 1; b <= currentRoom.benches; b++) {
      map.set(b, []);
    }
    for (const a of roomAssignments) {
      const list = map.get(a.benchIndex);
      if (list) list.push(a);
    }
    return Array.from(map.entries()).map(([benchIndex, seats]) => ({
      benchIndex,
      seats: seats.sort((x, y) => x.seatIndex - y.seatIndex),
    }));
  }, [currentRoom, roomAssignments]);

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
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <LayoutGrid className="h-4 w-4 text-primary" />
                Visual Seating Map
              </CardTitle>
              <CardDescription>
                Click any two seats (even across rooms) to swap students.
              </CardDescription>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={finderQuery}
                  onChange={(e) => setFinderQuery(e.target.value)}
                  placeholder="Find Roll No or Name..."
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
                  <SelectValue placeholder="Select Room" />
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

        <CardContent className="space-y-4">
          {/* Class Color Legend */}
          {allClasses.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted-foreground font-medium">Legend:</span>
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

          {/* Classroom Front / Invigilator Desk Indicator */}
          {currentRoom && (
            <div className="space-y-4">
              <div className="rounded-md bg-muted/70 border py-2 text-center text-xs font-semibold tracking-wider uppercase text-muted-foreground">
                Whiteboard / Invigilator Desk — {currentRoom.block} • Room {currentRoom.roomNumber} ({currentRoom.floor})
              </div>

              {/* Bench Grid */}
              <div
                className="grid gap-3"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, currentRoom.columns)}, minmax(0, 1fr))`,
                }}
              >
                {benches.map(({ benchIndex, seats }) => {
                  const benchClasses = seats
                    .map((s) => (s.studentId ? studentMap.get(s.studentId)?.className : null))
                    .filter((c): c is string => Boolean(c));
                  const hasSameClassNeighbor =
                    benchClasses.length >= 2 &&
                    new Set(benchClasses).size < benchClasses.length;

                  return (
                    <div
                      key={benchIndex}
                      className={`rounded-xl border p-2.5 bg-card shadow-xs ${
                        hasSameClassNeighbor ? 'border-amber-400 ring-1 ring-amber-300/60' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          Bench {benchIndex}
                        </span>
                        {hasSameClassNeighbor && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700"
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
                          gridTemplateColumns: `repeat(${currentRoom.seatsPerBench}, minmax(0, 1fr))`,
                        }}
                      >
                        {seats.map((seat) => {
                          const stu = seat.studentId ? studentMap.get(seat.studentId) : null;
                          const isSelected = selectedSeatId === seat.id;
                          const isMatched = matchedSeatIds.has(seat.id);
                          const color = stu ? getClassColor(stu.className, allClasses) : null;

                          return (
                            <button
                              key={seat.id}
                              type="button"
                              onClick={() => handleSeatClick(seat.id)}
                              className={`text-left rounded-lg border p-2 transition-all cursor-pointer min-h-[68px] flex flex-col justify-between ${
                                stu && color
                                  ? `${color.bg} ${color.border} ${color.text}`
                                  : 'bg-muted/30 border-dashed border-muted-foreground/30 text-muted-foreground'
                              } ${
                                isSelected
                                  ? 'ring-2 ring-primary ring-offset-1 scale-[1.02]'
                                  : 'hover:brightness-95'
                              } ${
                                isMatched ? 'ring-2 ring-rose-500 ring-offset-1' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 w-full">
                                <span className="text-[10px] font-mono opacity-70">
                                  {getSeatPositionName(seat.seatIndex, currentRoom.seatsPerBench)}
                                </span>
                                {stu && (
                                  <span className="text-[10px] font-semibold truncate">
                                    {stu.className}
                                  </span>
                                )}
                              </div>
                              {stu ? (
                                <div className="mt-1">
                                  <div className="text-xs font-bold font-mono leading-tight">
                                    {stu.rollNumber}
                                  </div>
                                  <div className="text-[11px] font-medium truncate leading-tight mt-0.5">
                                    {stu.name}
                                  </div>
                                </div>
                              ) : (
                                <div className="text-[11px] italic text-center my-auto">
                                  Empty
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
