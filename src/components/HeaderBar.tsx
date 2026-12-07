'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import {
  Download,
  FileSpreadsheet,
  GraduationCap,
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
import { ExamState } from '@/types/exam';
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
}

export function HeaderBar({
  state,
  onImport,
  onLoadSample,
  onClearAll,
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

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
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
          <Dialog open={resetOpen} onOpenChange={setResetOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Workspace Data Options</DialogTitle>
                <DialogDescription>
                  Load the built-in 60-student sample dataset across Block A &amp; Block B, or clear all data to start fresh.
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
                    toast.success('Sample data loaded (5 rooms, 60 students).');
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
