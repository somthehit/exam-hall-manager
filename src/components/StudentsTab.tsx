'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ClipboardPaste,
  Download,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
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
import { Student } from '@/types/exam';
import {
  downloadSampleStudentsCsv,
  importStudentsFromFile,
  parsePastedStudents,
} from '@/lib/excelIO';
import { getClassColor, sortStudentsDeterministically } from '@/lib/seatingEngine';
import { toast } from 'sonner';

interface StudentsTabProps {
  students: Student[];
  onSaveStudents: (students: Student[]) => void;
}

export function StudentsTab({ students, onSaveStudents }: StudentsTabProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');

  // Single add form
  const [symbolNumber, setSymbolNumber] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [name, setName] = useState('');
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('');

  // Bulk paste & CSV import
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);

  const allClasses = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.className))).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [students]);

  // Detect duplicate roll numbers
  const duplicateRolls = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of students) {
      const key = s.rollNumber.trim().toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return new Set(
      Array.from(counts.entries())
        .filter(([, c]) => c > 1)
        .map(([k]) => k)
    );
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortStudentsDeterministically(students).filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (!q) return true;
      return (
        s.rollNumber.toLowerCase().includes(q) ||
        (s.symbolNumber ?? '').toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        (s.section ?? '').toLowerCase().includes(q)
      );
    });
  }, [students, search, classFilter]);

  const handleSingleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = symbolNumber.trim();
    const r = rollNumber.trim();
    const n = name.trim();
    const c = className.trim() || 'General';
    const sec = section.trim();

    if (!r || !n) {
      toast.error('Roll Number and Student Name are required.');
      return;
    }

    if (students.some((s) => s.rollNumber.trim().toLowerCase() === r.toLowerCase())) {
      toast.error(`Roll Number "${r}" already exists in the roster.`);
      return;
    }

    const newStudent: Student = {
      id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rollNumber: r,
      ...(sym ? { symbolNumber: sym } : {}),
      name: n,
      className: c,
      ...(sec ? { section: sec } : {}),
    };

    onSaveStudents([...students, newStudent]);
    setSymbolNumber('');
    setRollNumber('');
    setName('');
    toast.success(`Added ${n} (${r}).`);
  };

  const handleStudentFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await importStudentsFromFile(file);
      const existingRolls = new Set(students.map((s) => s.rollNumber.trim().toLowerCase()));
      const uniqueNew = parsed.filter((s) => {
        const key = s.rollNumber.trim().toLowerCase();
        if (existingRolls.has(key)) return false;
        existingRolls.add(key);
        return true;
      });
      const dupCount = parsed.length - uniqueNew.length;
      onSaveStudents([...students, ...uniqueNew]);
      toast.success(
        `Imported ${uniqueNew.length} students from ${file.name}${
          dupCount > 0 ? ` (${dupCount} duplicates skipped)` : ''
        }.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import students CSV/Excel.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleBulkPaste = () => {
    if (!pasteText.trim()) {
      toast.error('Please paste student rows first.');
      return;
    }

    const { students: parsed, skipped } = parsePastedStudents(pasteText);
    if (parsed.length === 0) {
      toast.error(
        'No valid student rows found. Use Symbol Number, Roll Number, Name, Class, Section.'
      );
      return;
    }

    if (replaceExisting) {
      onSaveStudents(parsed);
      toast.success(
        `Replaced roster with ${parsed.length} students${skipped ? ` (${skipped} skipped)` : ''}.`
      );
    } else {
      const existingRolls = new Set(students.map((s) => s.rollNumber.trim().toLowerCase()));
      const uniqueNew = parsed.filter(
        (s) => !existingRolls.has(s.rollNumber.trim().toLowerCase())
      );
      const dupCount = parsed.length - uniqueNew.length;
      onSaveStudents([...students, ...uniqueNew]);
      toast.success(
        `Added ${uniqueNew.length} students${dupCount ? `, ${dupCount} duplicates skipped` : ''}${skipped ? `, ${skipped} invalid rows skipped` : ''}.`
      );
    }

    setPasteText('');
    setPasteOpen(false);
  };

  const deleteStudent = (id: string) => {
    onSaveStudents(students.filter((s) => s.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* Quick Add Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="h-4 w-4 text-primary" />
            Add Student
          </CardTitle>
          <CardDescription>
            Add an individual student or use Bulk Paste to import directly from Excel / Google Sheets.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSingleAdd} className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="stu-symbol">Symbol No.</Label>
              <Input
                id="stu-symbol"
                value={symbolNumber}
                onChange={(e) => setSymbolNumber(e.target.value)}
                placeholder="e.g. 80001"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stu-roll">Roll Number *</Label>
              <Input
                id="stu-roll"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. 801"
              />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="stu-name">Full Name *</Label>
              <Input
                id="stu-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stu-class">Class / Grade</Label>
              <Input
                id="stu-class"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. Grade 10"
              />
            </div>
            <div className="flex gap-2">
              <div className="w-20 space-y-1.5">
                <Label htmlFor="stu-sec">Sec</Label>
                <Input
                  id="stu-sec"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="A"
                />
              </div>
              <Button type="submit" className="flex-1">
                <Plus className="h-4 w-4 mr-1" />
                Add
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Roster Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-primary" />
              Student Roster ({students.length})
            </CardTitle>
            <CardDescription>
              Search by roll number, symbol number, name, or class. Duplicate roll numbers are highlighted.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={handleStudentFileImport}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4 mr-1.5" />
              Import Students CSV
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                downloadSampleStudentsCsv();
                toast.success('Sample students CSV downloaded.');
              }}
              title="Download sample CSV format for student upload"
            >
              <Download className="h-4 w-4 mr-1.5" />
              Sample CSV
            </Button>

            <Button variant="outline" size="sm" onClick={() => setPasteOpen(true)}>
              <ClipboardPaste className="h-4 w-4 mr-1.5" />
              Bulk Paste
            </Button>
            <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
              <DialogContent className="max-w-xl">
                <DialogHeader>
                  <DialogTitle>Bulk Paste Students from Excel or CSV</DialogTitle>
                  <DialogDescription>
                    Copy rows from Excel/Google Sheets or paste CSV lines. With a header row the
                    columns are matched automatically:
                    <code className="text-xs bg-muted px-1 py-0.5 rounded block mt-1">
                      Symbol Number, Roll Number, Student Name, Class/Grade, Section (optional)
                    </code>
                    <span className="block mt-1 text-xs">
                      Without a header, the order is: Roll Number, Student Name, Class/Grade,
                      Section (optional).
                    </span>
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-xs"
                      onClick={downloadSampleStudentsCsv}
                    >
                      <Download className="h-3.5 w-3.5 mr-1" />
                      Download Sample Students CSV
                    </Button>
                  </div>
                  <Textarea
                    rows={8}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={`Symbol Number\tRoll Number\tStudent Name\tClass / Grade\tSection\n80001\t801\tAarav Sharma\tGrade 10\tA\n80002\t802\tBipana Rai\tGrade 10\tA\n90001\t901\tAnish Bista\tGrade 11\tB`}
                    className="font-mono text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceExisting}
                      onChange={(e) => setReplaceExisting(e.target.checked)}
                      className="rounded border-input"
                    />
                    Replace existing student roster (otherwise appends &amp; skips duplicate roll numbers)
                  </label>
                </div>

                <DialogFooter>
                  <Button variant="outline" onClick={() => setPasteOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleBulkPaste}>Import Pasted Rows</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {students.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => {
                  onSaveStudents([]);
                  toast.info('Cleared all students.');
                }}
              >
                <Trash2 className="h-4 w-4 mr-1" />
                Clear Roster
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {duplicateRolls.size > 0 && (
            <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
              <span>
                <strong>Duplicate Roll Numbers Detected:</strong> {duplicateRolls.size} roll number(s) appear more than once. Please review highlighted rows.
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search roll number or student name..."
                className="pl-9"
              />
            </div>

            <Select
              value={classFilter}
              onValueChange={(v) => {
                if (v) setClassFilter(v);
              }}
            >
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Filter by class" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Classes ({students.length})</SelectItem>
                {allClasses.map((cls) => (
                  <SelectItem key={cls} value={cls}>
                    {cls}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="text-center py-10 border rounded-lg border-dashed text-sm text-muted-foreground">
              {students.length === 0
                ? 'No students in roster yet. Add students above, paste from Excel, or import a file.'
                : 'No students match your current search or class filter.'}
            </div>
          ) : (
            <div className="rounded-md border max-h-[460px] overflow-auto">
              <Table>
                <TableHeader className="sticky top-0 bg-card z-10">
                  <TableRow>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead>Roll Number</TableHead>
                    <TableHead>Symbol No.</TableHead>
                    <TableHead>Student Name</TableHead>
                    <TableHead>Class / Grade</TableHead>
                    <TableHead>Section</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStudents.map((stu, idx) => {
                    const isDup = duplicateRolls.has(stu.rollNumber.trim().toLowerCase());
                    const clsColor = getClassColor(stu.className, allClasses);
                    return (
                      <TableRow key={stu.id} className={isDup ? 'bg-red-50/70' : ''}>
                        <TableCell className="text-xs text-muted-foreground">{idx + 1}</TableCell>
                        <TableCell className="font-mono font-semibold text-xs sm:text-sm">
                          {stu.rollNumber}
                          {isDup && (
                            <Badge variant="destructive" className="ml-2 text-[10px] py-0">
                              Duplicate
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {stu.symbolNumber || '—'}
                        </TableCell>
                        <TableCell className="font-medium">{stu.name}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={clsColor.badge}>
                            {stu.className}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {stu.section || '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            onClick={() => deleteStudent(stu.id)}
                            title="Remove Student"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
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
    </div>
  );
}
