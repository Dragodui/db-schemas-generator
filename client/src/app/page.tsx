'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Check, ChevronDown, Copy, Loader2, Plus, Share2 } from 'lucide-react';
import SchemaEditor from '@/components/schema-editor';
import { ShareDialog } from '@/components/share-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/context/auth-context';
import { useAutosave, SaveStatus } from '@/hooks/use-autosave';
import { AccessLevel, api, Schema, SchemaWithAccess } from '@/lib/api';
import { ExportFormat, JSONSchema } from '@/lib/types';

const DRAFT_KEY = 'schemaDraft';
const UNTITLED = 'Untitled schema';

interface Doc {
  id: number | null;
  name: string;
  schema: JSONSchema;
  access: AccessLevel;
  meta: Schema | null; // server copy, for sharing settings
}

const newDoc = (): Doc => ({ id: null, name: UNTITLED, schema: { tables: [] }, access: 'owner', meta: null });

function setUrl(id: number | null) {
  window.history.replaceState(null, '', id ? `/?schema=${id}` : '/');
}

function SaveIndicator({ status, error, signedIn }: { status: SaveStatus; error: string; signedIn: boolean }) {
  if (!signedIn) {
    return (
      <span className="text-xs text-muted-foreground">
        <Link href="/login" className="text-blue-600 hover:underline">Sign in</Link> to save
      </span>
    );
  }
  switch (status) {
    case 'saving':
      return <span className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />Saving…</span>;
    case 'saved':
      return <span className="flex items-center gap-1 text-xs text-muted-foreground"><Check className="h-3 w-3 text-green-500" />Saved</span>;
    case 'unsaved':
      return <span className="text-xs text-amber-600">Unsaved</span>;
    case 'error':
      return (
        <span className="flex items-center gap-1 text-xs text-red-500" title={error}>
          <AlertCircle className="h-3 w-3" />Save failed
        </span>
      );
    default:
      return null;
  }
}

export default function Home() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [doc, setDoc] = useState<Doc>(newDoc);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [mySchemas, setMySchemas] = useState<Schema[]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const docRef = useRef(doc);
  docRef.current = doc;

  const editable = doc.access === 'owner' || doc.access === 'edit';
  const canSave = isAuthenticated && editable;

  const refreshList = useCallback(async () => {
    if (!isAuthenticated) return setMySchemas([]);
    try {
      setMySchemas(await api.getMySchemas());
    } catch {
      /* list is optional */
    }
  }, [isAuthenticated]);

  const value = useMemo(() => ({ name: doc.name, schema: doc.schema }), [doc.name, doc.schema]);

  const save = useCallback(async (v: { name: string; schema: JSONSchema }) => {
    const current = docRef.current;
    const name = v.name.trim() || UNTITLED;
    if (current.id) {
      const updated = await api.updateSchema(current.id, { name, data: v.schema });
      setDoc(d => (d.id === updated.id ? { ...d, meta: updated } : d));
    } else {
      if (v.schema.tables.length === 0) return; // nothing worth saving yet
      const created = await api.createSchema(name, v.schema);
      setDoc(d => ({ ...d, id: created.id, access: 'owner', meta: created }));
      setUrl(created.id);
      localStorage.removeItem(DRAFT_KEY);
    }
    void refreshList();
  }, [refreshList]);

  const autosave = useAutosave({ value, enabled: ready && canSave, save });

  // Keep unsaved work of signed-out users in the browser.
  useEffect(() => {
    if (!ready || isAuthenticated || doc.id) return;
    localStorage.setItem(DRAFT_KEY, JSON.stringify(value));
  }, [value, ready, isAuthenticated, doc.id]);

  const open = useCallback((s: SchemaWithAccess | Schema, access: AccessLevel) => {
    const next: Doc = { id: s.id, name: s.name, schema: s.data ?? { tables: [] }, access, meta: s };
    autosave.markSaved({ name: next.name, schema: next.schema });
    setDoc(next);
    setUrl(s.id);
    setLoadError('');
  }, [autosave]);

  // Initial load: ?schema=<id>, else a local draft.
  useEffect(() => {
    if (authLoading) return;
    const id = Number(new URLSearchParams(window.location.search).get('schema'));
    if (id) {
      api.getSchema(id)
        .then(s => open(s, s.access_level))
        .catch(err => setLoadError(err instanceof Error ? err.message : 'Failed to load schema'))
        .finally(() => setReady(true));
      return;
    }
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
      if (draft?.schema?.tables) {
        setDoc({ ...newDoc(), name: draft.name || UNTITLED, schema: draft.schema });
      }
    } catch {
      /* ignore broken drafts */
    }
    setReady(true);
    // Runs once auth is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  const switchTo = async (s: Schema) => {
    await autosave.saveNow();
    open(s, 'owner');
  };

  const createNew = async () => {
    await autosave.saveNow();
    autosave.reset();
    setDoc(newDoc());
    setUrl(null);
    setLoadError('');
  };

  const saveCopy = async () => {
    try {
      const created = await api.createSchema(`${doc.name} (copy)`, doc.schema);
      open(created, 'owner');
      void refreshList();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not copy schema');
    }
  };

  const exportScript = async (format: ExportFormat) => (await api.exportDirect(doc.schema, format)).sql;

  const header = (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Input
          value={doc.name}
          onChange={(e) => setDoc(d => ({ ...d, name: e.target.value }))}
          onBlur={() => !doc.name.trim() && setDoc(d => ({ ...d, name: UNTITLED }))}
          readOnly={!editable}
          maxLength={128}
          aria-label="Schema name"
          className="h-8 text-sm font-medium"
        />
        {doc.access === 'owner' && isAuthenticated && (
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={() => setShareOpen(true)}
            disabled={!doc.id}
            title={doc.id ? 'Share' : 'Add a table first: the schema is saved automatically'}
          >
            <Share2 className="h-4 w-4" />
          </Button>
        )}
        <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={createNew} title="New schema">
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2">
        {editable ? (
          <SaveIndicator status={autosave.status} error={autosave.error} signedIn={isAuthenticated} />
        ) : (
          <span className="text-xs text-muted-foreground">Viewing a public schema</span>
        )}
        {!editable && isAuthenticated && (
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={saveCopy}>
            <Copy className="mr-1 h-3 w-3" />
            Save a copy
          </Button>
        )}
        {isAuthenticated && mySchemas.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground">
                My schemas ({mySchemas.length})
                <ChevronDown className="ml-1 h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-auto">
              {mySchemas.map(s => (
                <DropdownMenuItem key={s.id} onClick={() => switchTo(s)}>
                  <span className="truncate">{s.name}</span>
                  {doc.id === s.id && <Check className="ml-auto h-4 w-4" />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard">Manage schemas…</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {autosave.status === 'error' && <p className="text-xs text-red-500">{autosave.error}</p>}
      {loadError && <p className="text-xs text-red-500">{loadError}</p>}
    </div>
  );

  return (
    <>
      <SchemaEditor
        schema={ready ? doc.schema : null}
        onSchemaChange={editable ? (schema) => setDoc(d => ({ ...d, schema })) : undefined}
        schemaName={doc.name}
        panelHeader={header}
        exportScript={exportScript}
      />
      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        schema={doc.meta}
        onUpdate={(changes) => setDoc(d => (d.meta ? { ...d, meta: { ...d.meta, ...changes } } : d))}
      />
    </>
  );
}
