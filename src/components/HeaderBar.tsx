'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  Check,
  Download,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  LogOut,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
} from '@/components/ui/select';
import { ExamState } from '@/types/exam';
import { ExamSummary } from '@/lib/examRepository';
import { getUniqueBlocks } from '@/lib/seatingEngine';
import {
  downloadBlankExcelTemplate,
  exportExamWorkbook,
  importExcelOrCsvFile,
  ExcelImportResult,
} from '@/lib/excelIO';
import { toast } from 'sonner';

interface HeaderBarProps {
  state: ExamState;
  onImport: (result: ExcelImportResult) => void;
  onLoadSample: () => void;
  onClearAll: () => void;
  userEmail?: string | null;
  userName?: string | null;
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  exams?: ExamSummary[];
  activeExam?: ExamSummary | null;
  onSelectExam?: (examId: string) => void;
  onOpenNewExam?: () => void;
  onToggleArchiveExam?: () => void;
  onSignOut?: () => void;
}

export function HeaderBar({
  state,
  onImport,
  onLoadSample,
  onClearAll,
  userEmail,
  userName,
  saveStatus = 'idle',
  exams = [],
  activeExam,
  onSelectExam,
  onOpenNewExam,
  onToggleArchiveExam,
  onSignOut,
}: HeaderBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [resetOpen, setResetOpen] = React.useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await importExcelOrCsvFile(file);
      onImport(result);
      toast.success(result.summary);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const blocks = getUniqueBlocks(state.rooms);

  return (
    <header className="border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 sticky top-0 z-30 print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            title="Back to Home"
            className="h-10 w-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm shrink-0 hover:opacity-90 transition-opacity"
          >
            <GraduationCap className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                Exam Hall &amp; Auto-Seat Manager
              </h1>
              <Badge variant="secondary" className="text-[11px] font-medium">
                {blocks.length} {blocks.length === 1 ? 'Block' : 'Blocks'} • {state.rooms.length} Rooms
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              {state.meta.institutionName || 'Configure institution in Dashboard'}
              {state.meta.examTitle ? ` • ${state.meta.examTitle}` : ''}
              {state.meta.examDateBS ? ` • ${state.meta.examDateBS}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          {saveStatus === 'saving' && (
            <Badge variant="outline" className="text-[11px] gap-1 text-amber-700 border-amber-300 bg-amber-50">
              <Loader2 className="h-3 w-3 animate-spin" />
              Saving...
            </Badge>
          )}
          {saveStatus === 'saved' && (
            <Badge variant="outline" className="text-[11px] gap-1 text-emerald-700 border-emerald-300 bg-emerald-50">
              <Check className="h-3 w-3" />
              Saved
            </Badge>
          )}

          {exams.length > 0 && activeExam && onSelectExam && (
            <Select
              value={activeExam.id}
              onValueChange={(v) => {
                if (v) onSelectExam(v);
              }}
            >
              <SelectTrigger className="h-8 w-[210px] text-xs bg-white">
                <span className="truncate">
                  {activeExam.exam_name} ({activeExam.status})
                </span>
              </SelectTrigger>
              <SelectContent>
                {exams.map((ex) => (
                  <SelectItem key={ex.id} value={ex.id}>
                    {ex.exam_name} {ex.academic_year ? `• ${ex.academic_year}` : ''} (
                    {ex.status.charAt(0).toUpperCase() + ex.status.slice(1)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {onOpenNewExam && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50"
              onClick={onOpenNewExam}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              New Exam
            </Button>
          )}

          {activeExam && onToggleArchiveExam && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onToggleArchiveExam}
              title={
                activeExam.status === 'archived'
                  ? 'Restore Exam to Active'
                  : 'Archive Completed Exam'
              }
            >
              {activeExam.status === 'archived' ? (
                <ArchiveRestore className="h-4 w-4 text-emerald-600" />
              ) : (
                <Archive className="h-4 w-4 text-slate-600" />
              )}
            </Button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={handleFileChange}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4 mr-1.5" />
            Import Excel / CSV
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              downloadBlankExcelTemplate();
              toast.success('Blank 5-tab Excel template downloaded.');
            }}
          >
            <FileSpreadsheet className="h-4 w-4 mr-1.5" />
            Blank Format
          </Button>

          <Button
            size="sm"
            className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs cursor-pointer"
            onClick={() => {
              exportExamWorkbook(state);
              toast.success('Exported 5-tab Exam Hall workbook (.xlsx).');
            }}
          >
            <Download className="h-4 w-4 mr-1.5" />
            Export .xlsx
          </Button>

          <Button
            variant="ghost"
            size="sm"
            title="Reset or Load Sample Data"
            onClick={() => setResetOpen(true)}
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
          {userEmail && onSignOut && (
            <div className="flex items-center gap-1.5 pl-1 border-l border-slate-200">
              <span className="hidden xl:inline text-[11px] text-slate-600 max-w-[160px] truncate">
                {userName || userEmail}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs text-slate-700 hover:text-destructive"
                onClick={onSignOut}
                title={`Sign out (${userEmail})`}
              >
                <LogOut className="h-3.5 w-3.5 mr-1" />
                Sign Out
              </Button>
            </div>
          )}

          <Dialog open={resetOpen} onOpenChange={setResetOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Workspace Data Options</DialogTitle>
                <DialogDescription>
                  Load the built-in sample dataset across Block A &amp; Block B, or clear all
                  workspace data to start fresh.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button
                  variant="destructive"
                  onClick={() => {
                    onClearAll();
                    setResetOpen(false);
                    toast.info('All workspace data cleared.');
                  }}
                >
                  Clear All Data
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    onLoadSample();
                    setResetOpen(false);
                    toast.success('Sample data loaded (4 rooms, 30 students).');
                  }}
                >
                  Load Sample Data
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}
