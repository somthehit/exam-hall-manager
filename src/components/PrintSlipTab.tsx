'use client';

import React, { useMemo, useState } from 'react';
import { ClipboardList, DoorOpen, FileCheck2, Printer } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ExamState, Room } from '@/types/exam';
import {
  formatBenchSeatLabel,
  getRoomCapacity,
  getSeatPositionName,
  sortRoomsDeterministically,
} from '@/lib/seatingEngine';

interface PrintSlipTabProps {
  state: ExamState;
}

type PrintMode = 'attendance' | 'door_chart' | 'master_summary';

export function PrintSlipTab({ state }: PrintSlipTabProps) {
  const activeRooms = useMemo(
    () => sortRoomsDeterministically(state.rooms.filter((r) => r.isActive)),
    [state.rooms]
  );

  const [selectedRoomId, setSelectedRoomId] = useState<string>('ALL');
  const [printMode, setPrintMode] = useState<PrintMode>('attendance');

  const studentMap = useMemo(
    () => new Map(state.students.map((s) => [s.id, s])),
    [state.students]
  );

  const roomsToPrint = useMemo(() => {
    if (selectedRoomId === 'ALL') return activeRooms;
    return activeRooms.filter((r) => r.id === selectedRoomId);
  }, [activeRooms, selectedRoomId]);

  const getRoomRows = (room: Room) => {
    const rows = state.assignments
      .filter((a) => a.roomId === room.id && a.studentId !== null)
      .sort((a, b) => {
        if (a.benchIndex !== b.benchIndex) return a.benchIndex - b.benchIndex;
        return a.seatIndex - b.seatIndex;
      })
      .map((a) => ({
        assignment: a,
        student: a.studentId ? studentMap.get(a.studentId)! : null,
      }))
      .filter((r) => r.student !== null);

    const classCounts = new Map<string, number>();
    for (const r of rows) {
      const cls = r.student!.className;
      classCounts.set(cls, (classCounts.get(cls) ?? 0) + 1);
    }

    return { rows, classCounts: Array.from(classCounts.entries()) };
  };

  if (state.assignments.length === 0) {
    return (
      <Card className="print:hidden">
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          No seating plan generated yet. Run Auto-Arrange from the Dashboard first to generate printable A4 room slips.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Print Controls (hidden on actual print) */}
      <Card className="print:hidden">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Printer className="h-4 w-4 text-primary" />
              Print-Ready A4 Room Slips
            </CardTitle>
            <CardDescription>
              Choose Room Attendance Sheet (with Answer Sheet No. &amp; Signature) or Door Chart, then print to A4.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border p-0.5 bg-muted/50">
              <Button
                type="button"
                variant={printMode === 'attendance' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setPrintMode('attendance')}
              >
                <FileCheck2 className="h-3.5 w-3.5 mr-1.5" />
                Attendance Sheet
              </Button>
              <Button
                type="button"
                variant={printMode === 'door_chart' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setPrintMode('door_chart')}
              >
                <DoorOpen className="h-3.5 w-3.5 mr-1.5" />
                Door Chart
              </Button>
              <Button
                type="button"
                variant={printMode === 'master_summary' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setPrintMode('master_summary')}
              >
                <ClipboardList className="h-3.5 w-3.5 mr-1.5" />
                Master Summary
              </Button>
            </div>

            {printMode !== 'master_summary' && (
              <Select
                value={selectedRoomId}
                onValueChange={(v) => {
                  if (v) setSelectedRoomId(v);
                }}
              >
                <SelectTrigger className="w-[200px] h-9">
                  <SelectValue placeholder="Select Room" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Active Rooms ({activeRooms.length})</SelectItem>
                  {activeRooms.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.block} • {r.roomNumber}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Button size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4 mr-1.5" />
              Print A4
            </Button>
          </div>
        </CardHeader>
      </Card>

      {/* Printable A4 Pages */}
      {printMode === 'master_summary' ? (
        <section className="bg-white text-black border rounded-xl p-6 sm:p-8 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-0">
          <div className="border-b-2 border-black pb-3 mb-4 text-center">
            <h2 className="text-lg font-bold uppercase tracking-wide">
              {state.meta.institutionName || 'Examination Hall Management'}
            </h2>
            <p className="text-sm font-semibold mt-0.5">
              {state.meta.examTitle || 'Examination'} — Master Room &amp; Capacity Summary
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs">
              {state.meta.examDateAD && (
                <span>
                  <strong>Date:</strong> {state.meta.examDateAD}
                  {state.meta.examDateBS ? ` (${state.meta.examDateBS})` : ''}
                </span>
              )}
              {state.meta.shiftTime && (
                <span>
                  <strong>Shift:</strong> {state.meta.shiftTime}
                </span>
              )}
              <span>
                <strong>Total Students:</strong> {state.students.length}
              </span>
            </div>
          </div>

          <table className="w-full border-collapse text-xs mb-6">
            <thead>
              <tr className="bg-neutral-100">
                <th className="border border-black px-2 py-1.5 text-left">Block</th>
                <th className="border border-black px-2 py-1.5 text-left">Room</th>
                <th className="border border-black px-2 py-1.5 text-left">Floor</th>
                <th className="border border-black px-2 py-1.5 text-right">Capacity</th>
                <th className="border border-black px-2 py-1.5 text-right">Seated</th>
                <th className="border border-black px-2 py-1.5 text-right">Remaining</th>
                <th className="border border-black px-2 py-1.5 text-left">Classes &amp; Roll Range</th>
              </tr>
            </thead>
            <tbody>
              {activeRooms.map((room) => {
                const { rows, classCounts } = getRoomRows(room);
                const cap = getRoomCapacity(room);
                const rolls = rows.map((r) => r.student!.rollNumber);
                const rangeText =
                  rolls.length > 0 ? `${rolls[0]} – ${rolls[rolls.length - 1]}` : '—';
                return (
                  <tr key={room.id}>
                    <td className="border border-black px-2 py-1.5 font-medium">{room.block}</td>
                    <td className="border border-black px-2 py-1.5 font-bold">{room.roomNumber}</td>
                    <td className="border border-black px-2 py-1.5">{room.floor}</td>
                    <td className="border border-black px-2 py-1.5 text-right">{cap}</td>
                    <td className="border border-black px-2 py-1.5 text-right font-semibold">
                      {rows.length}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right">
                      {Math.max(0, cap - rows.length)}
                    </td>
                    <td className="border border-black px-2 py-1.5">
                      {classCounts.map(([c, n]) => `${c} (${n})`).join(', ') || 'Empty'}{' '}
                      <span className="text-neutral-500 ml-1">[{rangeText}]</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="mt-10 pt-4 flex justify-between text-xs">
            <div className="text-center pt-6 border-t border-black w-48">Prepared By</div>
            <div className="text-center pt-6 border-t border-black w-48">Exam Controller</div>
          </div>
        </section>
      ) : (
      <div className="space-y-8 print:space-y-0">
        {roomsToPrint.map((room, roomIdx) => {
          const { rows, classCounts } = getRoomRows(room);
          if (rows.length === 0) return null;

          return (
            <section
              key={room.id}
              className={`bg-white text-black border rounded-xl p-6 sm:p-8 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-0 ${
                roomIdx < roomsToPrint.length - 1 ? 'print:break-after-page' : ''
              }`}
            >
              {/* Header */}
              <div className="border-b-2 border-black pb-3 mb-4 text-center">
                <h2 className="text-lg font-bold uppercase tracking-wide">
                  {state.meta.institutionName || 'Examination Hall Management'}
                </h2>
                <p className="text-sm font-semibold mt-0.5">
                  {state.meta.examTitle || 'Examination'}
                  {state.meta.academicYear ? ` (${state.meta.academicYear})` : ''}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs">
                  <span>
                    <strong>Block / Room:</strong> {room.block} — {room.roomNumber} ({room.floor})
                  </span>
                  {state.meta.examDateAD && (
                    <span>
                      <strong>Date:</strong> {state.meta.examDateAD}
                      {state.meta.examDateBS ? ` (${state.meta.examDateBS})` : ''}
                    </span>
                  )}
                  {state.meta.shiftTime && (
                    <span>
                      <strong>Time:</strong> {state.meta.shiftTime}
                    </span>
                  )}
                </div>
              </div>

              {/* Sub-header */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
                <div className="font-bold uppercase tracking-wider bg-neutral-100 px-2.5 py-1 border border-neutral-300 rounded">
                  {printMode === 'attendance'
                    ? 'Exam Hall Attendance & Answer Sheet Record'
                    : 'Exam Hall Door Seating Chart'}
                </div>
                <div className="flex flex-wrap gap-2">
                  <span>
                    <strong>Total Seated:</strong> {rows.length}
                  </span>
                  {classCounts.map(([cls, cnt]) => (
                    <span key={cls} className="border border-neutral-300 px-1.5 py-0.5 rounded">
                      {cls}: {cnt}
                    </span>
                  ))}
                </div>
              </div>

              {printMode === 'attendance' ? (
                <>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-neutral-100">
                        <th className="border border-black px-2 py-1.5 text-center w-10">S.N.</th>
                        <th className="border border-black px-2 py-1.5 text-center w-20">Bench / Seat</th>
                        <th className="border border-black px-2 py-1.5 text-left w-28">Roll No.</th>
                        <th className="border border-black px-2 py-1.5 text-left">Student Name</th>
                        <th className="border border-black px-2 py-1.5 text-left w-28">Class / Grade</th>
                        <th className="border border-black px-2 py-1.5 text-center w-32">Answer Sheet No.</th>
                        <th className="border border-black px-2 py-1.5 text-center w-32">Signature</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ assignment, student }, i) => (
                        <tr key={assignment.id}>
                          <td className="border border-black px-2 py-2 text-center">{i + 1}</td>
                          <td className="border border-black px-2 py-2 text-center font-mono">
                            {formatBenchSeatLabel(
                              assignment.benchIndex,
                              assignment.seatIndex,
                              room.seatsPerBench
                            )}
                          </td>
                          <td className="border border-black px-2 py-2 font-mono font-bold">
                            {student!.rollNumber}
                          </td>
                          <td className="border border-black px-2 py-2 font-medium">
                            {student!.name}
                          </td>
                          <td className="border border-black px-2 py-2">
                            {student!.className}
                            {student!.section ? ` (${student!.section})` : ''}
                          </td>
                          <td className="border border-black px-2 py-2"></td>
                          <td className="border border-black px-2 py-2"></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Invigilator Footer */}
                  <div className="mt-8 pt-4 grid grid-cols-3 gap-6 text-xs">
                    <div>
                      <p>Present: __________</p>
                      <p className="mt-2">Absent: __________</p>
                    </div>
                    <div className="text-center pt-6 border-t border-black mt-4">
                      Invigilator Signature
                    </div>
                    <div className="text-center pt-6 border-t border-black mt-4">
                      Exam Superintendent
                    </div>
                  </div>
                </>
              ) : (
                /* Door Chart Mode */
                <div className="space-y-4">
                  <div
                    className="grid gap-2.5"
                    style={{
                      gridTemplateColumns: `repeat(${Math.max(1, room.columns)}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({ length: room.benches }, (_, idx) => idx + 1).map((benchNo) => {
                      const benchSeats = rows.filter(
                        (r) => r.assignment.benchIndex === benchNo
                      );
                      return (
                        <div
                          key={benchNo}
                          className="border border-black rounded p-2 text-xs break-inside-avoid"
                        >
                          <div className="font-bold border-b border-neutral-400 pb-1 mb-1.5 text-center bg-neutral-100">
                            Bench {benchNo}
                          </div>
                          {benchSeats.length === 0 ? (
                            <div className="text-center text-neutral-400 italic py-2">
                              Empty
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {benchSeats.map(({ assignment, student }) => (
                                <div
                                  key={assignment.id}
                                  className="flex items-center justify-between gap-1 border-b border-dotted border-neutral-300 last:border-0 pb-0.5"
                                >
                                  <span className="font-mono font-bold">
                                    {getSeatPositionName(
                                      assignment.seatIndex,
                                      room.seatsPerBench
                                    )}
                                    : {student!.rollNumber}
                                  </span>
                                  <span className="truncate text-[11px]">
                                    {student!.className}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {state.meta.subjectOrNotes && (
                    <p className="text-xs border-t border-neutral-300 pt-2 italic">
                      <strong>Note:</strong> {state.meta.subjectOrNotes}
                    </p>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      )}
    </div>
  );
}
