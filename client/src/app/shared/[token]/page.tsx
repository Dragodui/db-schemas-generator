'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, Check, Edit3, Eye, Loader2 } from 'lucide-react';
import SchemaEditor from '@/components/schema-editor';
import { Button } from '@/components/ui/button';
import { useAutosave } from '@/hooks/use-autosave';
import { api, SchemaWithAccess } from '@/lib/api';
import { ExportFormat, JSONSchema } from '@/lib/types';

export default function SharedSchemaPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [meta, setMeta] = useState<SchemaWithAccess | null>(null);
  const [schema, setSchema] = useState<JSONSchema | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const metaRef = useRef(meta);
  metaRef.current = meta;

  const canEdit = meta?.access_level === 'edit' || meta?.access_level === 'owner';
  const value = useMemo(() => schema ?? { tables: [] }, [schema]);

  const save = useCallback(async (data: JSONSchema) => {
    const m = metaRef.current;
    if (!m) return;
    await api.updateSchema(m.id, { data }, m.access_level === 'owner' ? undefined : token);
  }, [token]);

  const autosave = useAutosave({ value, enabled: !!meta && canEdit, save });
  const { markSaved } = autosave;

  useEffect(() => {
    if (!token) return;
    api.getSchemaByShareToken(token)
      .then(data => {
        const s = data.data ?? { tables: [] };
        markSaved(s);
        setMeta(data);
        setSchema(s);
      })
      .catch(() => setError('This link is invalid or sharing was turned off.'))
      .finally(() => setLoading(false));
  }, [token, markSaved]);

  const exportScript = async (format: ExportFormat) => (await api.exportDirect(value, format)).sql;

  if (loading) {
    return (
      <div className="flex h-[calc(100svh-3.5rem)] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !meta) {
    return (
      <div className="flex h-[calc(100svh-3.5rem)] flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-lg text-muted-foreground">{error || 'Schema not found'}</p>
        <Button asChild variant="outline">
          <Link href="/">Go to the editor</Link>
        </Button>
      </div>
    );
  }

  const header = (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <h1 className="truncate font-semibold" title={meta.name}>{meta.name}</h1>
        <span
          className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs ${
            canEdit ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
          }`}
        >
          {canEdit ? <Edit3 className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          {canEdit ? 'Can edit' : 'View only'}
        </span>
      </div>
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        {!canEdit && 'Shared with you for viewing'}
        {canEdit && autosave.status === 'saving' && (<><Loader2 className="h-3 w-3 animate-spin" />Saving…</>)}
        {canEdit && autosave.status === 'saved' && (<><Check className="h-3 w-3 text-green-500" />All changes saved</>)}
        {canEdit && autosave.status === 'unsaved' && <span className="text-amber-600">Unsaved changes</span>}
        {canEdit && autosave.status === 'error' && (
          <span className="flex items-center gap-1 text-red-500"><AlertCircle className="h-3 w-3" />{autosave.error}</span>
        )}
      </p>
    </div>
  );

  return (
    <SchemaEditor
      schema={schema}
      onSchemaChange={canEdit ? setSchema : undefined}
      schemaName={meta.name}
      panelHeader={header}
      exportScript={exportScript}
    />
  );
}
