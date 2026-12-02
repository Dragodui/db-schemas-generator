'use client';

import { ReactNode, useState } from 'react';
import dynamic from 'next/dynamic';
import { Code, FileCode2, LayoutGrid, PanelLeft, PanelLeftClose } from 'lucide-react';
import { ExportFormat, JSONSchema } from '@/lib/types';
import { SchemaBuilder } from './schema-builder';
import JsonPanel from './json-panel';
import ExportDialog from './export-dialog';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

const SchemaGraph = dynamic(() => import('./schema-graph'), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-muted-foreground">Loading diagram…</div>,
});

type Tab = 'builder' | 'json';

interface SchemaEditorProps {
  schema: JSONSchema | null;
  /** Omit for read-only. */
  onSchemaChange?: (schema: JSONSchema) => void;
  schemaName?: string;
  /** Rendered at the top of the side panel (name, save status, actions). */
  panelHeader?: ReactNode;
  /** Generates the export script. */
  exportScript: (format: ExportFormat) => Promise<string>;
}

export default function SchemaEditor({ schema, onSchemaChange, schemaName, panelHeader, exportScript }: SchemaEditorProps) {
  const [tab, setTab] = useState<Tab>(onSchemaChange ? 'builder' : 'json');
  const [panelOpen, setPanelOpen] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const readOnly = !onSchemaChange;

  return (
    <div className="flex h-[calc(100svh-3.5rem)] w-full overflow-hidden">
      <aside
        className={cn(
          'flex shrink-0 flex-col border-r bg-background',
          panelOpen ? 'w-full sm:w-[420px]' : 'hidden'
        )}
      >
        {panelHeader && <div className="border-b p-3">{panelHeader}</div>}

        <div className="flex items-center gap-1 border-b bg-muted/30 p-2">
          <div className="flex flex-1 items-center gap-1 rounded-lg bg-muted p-1">
            {!readOnly && (
              <Button
                variant={tab === 'builder' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setTab('builder')}
                className="h-7 flex-1 text-xs"
              >
                <LayoutGrid className="mr-1 h-3 w-3" />
                Builder
              </Button>
            )}
            <Button
              variant={tab === 'json' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setTab('json')}
              className="h-7 flex-1 text-xs"
            >
              <Code className="mr-1 h-3 w-3" />
              JSON
            </Button>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8 sm:hidden" onClick={() => setPanelOpen(false)} aria-label="Show diagram">
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          {tab === 'builder' && onSchemaChange ? (
            <SchemaBuilder schema={schema} onSchemaChange={onSchemaChange} />
          ) : (
            <JsonPanel schema={schema} onSchemaChange={onSchemaChange} />
          )}
        </div>
      </aside>

      <main className={cn('min-w-0 flex-1 flex-col', panelOpen ? 'hidden sm:flex' : 'flex')}>
        <div className="flex items-center gap-2 border-b px-2 py-1.5">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setPanelOpen(!panelOpen)}
            aria-label={panelOpen ? 'Hide panel' : 'Show panel'}
          >
            {panelOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </Button>
          <span className="truncate text-sm font-medium">{schemaName || 'Untitled schema'}</span>
          {readOnly && <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">read-only</span>}
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => setExportOpen(true)}
            disabled={!schema || schema.tables.length === 0}
          >
            <FileCode2 className="mr-1 h-4 w-4" />
            Export SQL
          </Button>
        </div>
        <div className="min-h-0 flex-1">
          <SchemaGraph schema={schema} schemaName={schemaName} onSchemaChange={onSchemaChange} />
        </div>
      </main>

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} schemaName={schemaName} generate={exportScript} />
    </div>
  );
}
