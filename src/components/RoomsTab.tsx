'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  ClipboardPaste,
  Download,
  Edit2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { BlockId, Room } from '@/types/exam';
import {
  getClassColor,
  getRoomCapacity,
  getUniqueBlocks,
  sortRoomsDeterministically,
} from '@/lib/seatingEngine';
import {
  downloadSampleRoomsCsv,
  importRoomsFromFile,
  parsePastedRooms,
} from '@/lib/excelIO';
import { toast } from 'sonner';

interface RoomsTabProps {
  rooms: Room[];
  onSaveRooms: (rooms: Room[]) => void;
}

interface RoomFormState {
  block: BlockId;
  roomNumber: string;
  floor: string;
  benches: string;
  seatsPerBench: string;
  columns: string;
  isActive: boolean;
}

const EMPTY_FORM: RoomFormState = {
  block: 'Block A',
  roomNumber: '',
  floor: 'Ground',
  benches: '6',
  seatsPerBench: '2',
  columns: '3',
  isActive: true,
};

export function RoomsTab({ rooms, onSaveRooms }: RoomsTabProps) {
  const [blockFilter, setBlockFilter] = useState<string>('ALL');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RoomFormState>(EMPTY_FORM);

  // Bulk paste / CSV states
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);

  const uniqueBlocks = useMemo(() => {
    const existing = getUniqueBlocks(rooms);
    return existing.length > 0 ? existing : ['Block A', 'Block B'];
  }, [rooms]);

  const sortedRooms = useMemo(() => sortRoomsDeterministically(rooms), [rooms]);
  const filteredRooms =
    blockFilter === 'ALL'
      ? sortedRooms
      : sortedRooms.filter((r) => r.block.trim() === blockFilter);

  const openAdd = (defaultBlock?: string) => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      block: defaultBlock && defaultBlock !== 'ALL' ? defaultBlock : uniqueBlocks[0] ?? 'Block A',
    });
    setDialogOpen(true);
  };

  const openEdit = (room: Room) => {
    setEditingId(room.id);
    setForm({
      block: room.block,
      roomNumber: room.roomNumber,
      floor: room.floor,
      benches: String(room.benches),
      seatsPerBench: String(room.seatsPerBench),
      columns: String(room.columns),
      isActive: room.isActive,
    });
    setDialogOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const blockName = form.block.trim();
    const roomNumber = form.roomNumber.trim();
    if (!blockName) {
      toast.error('Block name is required (e.g. Block A, Block C, Science Block).');
      return;
    }
    if (!roomNumber) {
      toast.error('Room number is required.');
      return;
    }

    const benches = Math.max(1, Math.min(100, Number.parseInt(form.benches, 10) || 6));
    const seatsPerBench = Math.max(1, Math.min(4, Number.parseInt(form.seatsPerBench, 10) || 2));
    const columns = Math.max(1, Math.min(6, Number.parseInt(form.columns, 10) || 3));

    const duplicate = rooms.find(
      (r) =>
        r.id !== editingId &&
        r.block.trim().toLowerCase() === blockName.toLowerCase() &&
        r.roomNumber.trim().toLowerCase() === roomNumber.toLowerCase()
    );
    if (duplicate) {
      toast.error(`${roomNumber} already exists in ${blockName}.`);
      return;
    }

    if (editingId) {
      const updated = rooms.map((r) =>
        r.id === editingId
          ? {
              ...r,
              block: blockName,
              roomNumber,
              floor: form.floor.trim() || 'Ground',
              benches,
              seatsPerBench,
              columns,
              isActive: form.isActive,
            }
          : r
      );
      onSaveRooms(updated);
      toast.success(`Updated room ${roomNumber} (${blockName}).`);
    } else {
      const newRoom: Room = {
        id: `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        block: blockName,
        roomNumber,
        floor: form.floor.trim() || 'Ground',
        benches,
        seatsPerBench,
        columns,
        isActive: form.isActive,
      };
      onSaveRooms([...rooms, newRoom]);
      toast.success(`Added room ${roomNumber} to ${blockName}.`);
    }

    setDialogOpen(false);
  };

  const mergeOrReplaceRooms = (incoming: Room[], replace: boolean, sourceLabel: string) => {
    if (replace) {
      onSaveRooms(incoming);
      toast.success(`Replaced rooms with ${incoming.length} rooms from ${sourceLabel}.`);
      return;
    }

    const existingKeys = new Set(
      rooms.map((r) => `${r.block.trim().toLowerCase()}::${r.roomNumber.trim().toLowerCase()}`)
    );
    const uniqueNew = incoming.filter((r) => {
      const key = `${r.block.trim().toLowerCase()}::${r.roomNumber.trim().toLowerCase()}`;
      if (existingKeys.has(key)) return false;
      existingKeys.add(key);
      return true;
    });
    const skippedDups = incoming.length - uniqueNew.length;
    onSaveRooms([...rooms, ...uniqueNew]);
    toast.success(
      `Added ${uniqueNew.length} rooms from ${sourceLabel}${
        skippedDups > 0 ? ` (${skippedDups} duplicates skipped)` : ''
      }.`
    );
  };

  const handleRoomFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await importRoomsFromFile(file);
      mergeOrReplaceRooms(parsed, false, file.name);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import rooms CSV/Excel.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleBulkPasteRooms = () => {
    if (!pasteText.trim()) {
      toast.error('Please paste room rows first.');
      return;
    }
    const { rooms: parsed, skipped } = parsePastedRooms(pasteText);
    if (parsed.length === 0) {
      toast.error(
        'No valid room rows found. Format: Block, Room No, Floor, Benches, Seats/Bench, Grid Cols'
      );
      return;
    }
    mergeOrReplaceRooms(parsed, replaceExisting, 'pasted CSV');
    if (skipped > 0) {
      toast.info(`${skipped} invalid row(s) were skipped.`);
    }
    setPasteText('');
    setPasteOpen(false);
  };

  const toggleActive = (id: string) => {
    onSaveRooms(
      rooms.map((r) => (r.id === id ? { ...r, isActive: !r.isActive } : r))
    );
  };

  const deleteRoom = (room: Room) => {
    onSaveRooms(rooms.filter((r) => r.id !== room.id));
    toast.info(`Deleted room ${room.roomNumber}.`);
  };

  const totalActiveCap = rooms
    .filter((r) => r.isActive)
    .reduce((s, r) => s + getRoomCapacity(r), 0);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-primary" />
              Exam Blocks &amp; Rooms ({uniqueBlocks.length} Blocks • {totalActiveCap} Active Seats)
            </CardTitle>
            <CardDescription>
              Create any number of blocks (Block A, B, C, Science Block, etc.) or bulk-import rooms from CSV / Excel.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Select
              value={blockFilter}
              onValueChange={(v) => {
                if (v) setBlockFilter(v);
              }}
            >
              <SelectTrigger className="w-[155px] h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Blocks ({rooms.length})</SelectItem>
                {uniqueBlocks.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={handleRoomFileImport}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4 mr-1.5" />
              Import Rooms CSV
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setPasteOpen(true)}
            >
              <ClipboardPaste className="h-4 w-4 mr-1.5" />
              Bulk Paste
            </Button>

            <Button size="sm" onClick={() => openAdd(blockFilter)}>
              <Plus className="h-4 w-4 mr-1.5" />
              Add Room
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {filteredRooms.length === 0 ? (
            <div className="text-center py-10 border rounded-lg border-dashed text-sm text-muted-foreground">
              No rooms configured yet. Click &ldquo;Add Room&rdquo; or &ldquo;Import Rooms CSV&rdquo; to add rooms.
            </div>
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Block</TableHead>
                    <TableHead>Room No.</TableHead>
                    <TableHead>Floor</TableHead>
                    <TableHead className="text-right">Benches</TableHead>
                    <TableHead className="text-right">Seats / Bench</TableHead>
                    <TableHead className="text-right">Grid Cols</TableHead>
                    <TableHead className="text-right">Total Seats</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRooms.map((room) => {
                    const blockColor = getClassColor(room.block, uniqueBlocks);
                    return (
                      <TableRow key={room.id} className={!room.isActive ? 'opacity-55' : ''}>
                        <TableCell>
                          <Badge variant="outline" className={blockColor.badge}>
                            {room.block}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-semibold">{room.roomNumber}</TableCell>
                        <TableCell className="text-muted-foreground">{room.floor}</TableCell>
                        <TableCell className="text-right">{room.benches}</TableCell>
                        <TableCell className="text-right">{room.seatsPerBench}</TableCell>
                        <TableCell className="text-right">{room.columns}</TableCell>
                        <TableCell className="text-right font-semibold">
                          {getRoomCapacity(room)}
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => toggleActive(room.id)}
                            className="cursor-pointer"
                            title="Click to toggle active status"
                          >
                            <Badge variant={room.isActive ? 'default' : 'secondary'}>
                              {room.isActive ? 'Active' : 'Inactive'}
                            </Badge>
                          </button>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => openEdit(room)}
                              title="Edit Room"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              onClick={() => deleteRoom(room)}
                              title="Delete Room"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Room Dialog (with custom block support) */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit Exam Room' : 'Add Exam Room'}</DialogTitle>
            <DialogDescription>
              Type any block name (e.g. Block C, Science Block) or pick an existing block below.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="room-block">Block Name *</Label>
                <Input
                  id="room-block"
                  value={form.block}
                  onChange={(e) => setForm({ ...form, block: e.target.value })}
                  placeholder="e.g. Block C"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="room-num">Room Number *</Label>
                <Input
                  id="room-num"
                  value={form.roomNumber}
                  onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                  placeholder="e.g. C-101"
                  required
                />
              </div>
            </div>

            {/* Quick-pick existing blocks */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground mr-1">Quick pick:</span>
              {uniqueBlocks.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setForm({ ...form, block: b })}
                  className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors cursor-pointer ${
                    form.block.trim() === b
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/50 hover:bg-muted text-foreground'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="room-floor">Floor</Label>
              <Input
                id="room-floor"
                value={form.floor}
                onChange={(e) => setForm({ ...form, floor: e.target.value })}
                placeholder="e.g. Ground, 1st Floor, 2nd Floor"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="room-benches">Benches</Label>
                <Input
                  id="room-benches"
                  type="number"
                  min={1}
                  max={100}
                  value={form.benches}
                  onChange={(e) => setForm({ ...form, benches: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-seats">Seats / Bench</Label>
                <Select
                  value={form.seatsPerBench}
                  onValueChange={(v) => {
                    if (v) setForm({ ...form, seatsPerBench: v });
                  }}
                >
                  <SelectTrigger id="room-seats">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 Seat</SelectItem>
                    <SelectItem value="2">2 Seats</SelectItem>
                    <SelectItem value="3">3 Seats</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-cols">Grid Cols</Label>
                <Select
                  value={form.columns}
                  onValueChange={(v) => {
                    if (v) setForm({ ...form, columns: v });
                  }}
                >
                  <SelectTrigger id="room-cols">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">2 Cols</SelectItem>
                    <SelectItem value="3">3 Cols</SelectItem>
                    <SelectItem value="4">4 Cols</SelectItem>
                    <SelectItem value="5">5 Cols</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="text-xs text-muted-foreground bg-muted/50 rounded-md px-3 py-2">
              Room Capacity:{' '}
              <span className="font-semibold text-foreground">
                {(Number.parseInt(form.benches, 10) || 0) *
                  (Number.parseInt(form.seatsPerBench, 10) || 0)}{' '}
                seats
              </span>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingId ? 'Save Changes' : 'Add Room'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Paste Rooms CSV Dialog */}
      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Bulk Add Rooms (CSV / Excel Paste)</DialogTitle>
            <DialogDescription>
              Paste CSV or Excel rows in the format:{' '}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">
                Block, Room No, Floor, Benches, Seats/Bench, Grid Cols
              </code>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex justify-end">
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                onClick={downloadSampleRoomsCsv}
              >
                <Download className="h-3.5 w-3.5 mr-1" />
                Download Sample Rooms CSV
              </Button>
            </div>
            <Textarea
              rows={7}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`Block C, C-301, 2nd Floor, 8, 2, 4\nBlock C, C-302, 2nd Floor, 8, 2, 4\nScience Block, S-101, Ground, 10, 2, 5`}
              className="font-mono text-xs"
            />
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="rounded border-input"
              />
              Replace existing rooms (otherwise appends &amp; skips duplicate block+room)
            </label>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPasteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleBulkPasteRooms}>Import Pasted Rooms</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
