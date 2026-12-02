'use client';

import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { EXPORT_FORMATS, ExportFormat } from '@/lib/types';
import { downloadText, fileStem } from '@/lib/api';

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schemaName?: string;
  generate: (format: ExportFormat) => Promise<string>;
}

export default function ExportDialog({ open, onOpenChange, schemaName, generate }: ExportDialogProps) {
  const [format, setFormat] = useState<ExportFormat>('postgres');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Fresh state every time the dialog is opened.
  useEffect(() => {
    if (open) {
      setResult(null);
      setError('');
      setCopied(false);
    }
  }, [open]);

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    try {
      setResult(await generate(format));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Could not copy to clipboard');
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const ext = EXPORT_FORMATS.find(f => f.value === format)?.ext ?? 'sql';
    downloadText(result, `${fileStem(schemaName)}_${format}.${ext}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Export{schemaName ? `: ${schemaName}` : ' Schema'}</DialogTitle>
          <DialogDescription>Generate a database script from your schema</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 min-w-0">
          <div>
            <label className="text-sm font-medium">Format</label>
            <Select
              value={format}
              onValueChange={(v) => {
                setFormat(v as ExportFormat);
                // The result belongs to the previous format.
                setResult(null);
                setError('');
              }}
            >
              <SelectTrigger className="mt-1 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPORT_FORMATS.map(f => (
                  <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          {result && (
            <div className="relative">
              <pre className="bg-gray-100 dark:bg-gray-800 p-4 pr-20 rounded-lg text-xs font-mono overflow-auto max-h-96 whitespace-pre">
                {result}
              </pre>
              <Button variant="outline" size="sm" className="absolute top-2 right-2" onClick={handleCopy}>
                {copied ? 'Copied!' : 'Copy'}
              </Button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {result ? (
            <Button onClick={handleDownload}>Download File</Button>
          ) : (
            <Button onClick={handleGenerate} disabled={loading}>
              {loading ? 'Generating...' : 'Generate'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
