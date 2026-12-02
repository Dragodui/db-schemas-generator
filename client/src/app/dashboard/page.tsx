'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { MoreVertical } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { api, Schema } from '@/lib/api';
import { ExportFormat } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import ExportDialog from '@/components/export-dialog';

export default function DashboardPage() {
  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [schemas, setSchemas] = useState<Schema[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [exportingSchema, setExportingSchema] = useState<Schema | null>(null);

  const [deletingSchema, setDeletingSchema] = useState<Schema | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [renamingSchema, setRenamingSchema] = useState<Schema | null>(null);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace('/login?next=/dashboard');
    }
  }, [isAuthenticated, authLoading, router]);

  const loadSchemas = useCallback(async () => {
    try {
      setLoading(true);
      setSchemas((await api.getMySchemas()) ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load schemas');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadSchemas();
    }
  }, [isAuthenticated, loadSchemas]);

  const replaceSchema = (updated: Schema) => {
    setSchemas(prev => prev.map(s => (s.id === updated.id ? updated : s)));
  };

  const handleDelete = async () => {
    if (!deletingSchema) return;
    setDeleting(true);
    try {
      await api.deleteSchema(deletingSchema.id);
      setSchemas(prev => prev.filter(s => s.id !== deletingSchema.id));
      setDeletingSchema(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
      setDeletingSchema(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingSchema || !newName.trim()) return;
    setRenaming(true);
    try {
      replaceSchema(await api.updateSchema(renamingSchema.id, { name: newName.trim() }));
      setRenamingSchema(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed');
    } finally {
      setRenaming(false);
    }
  };

  const togglePublic = async (schema: Schema) => {
    try {
      replaceSchema(await api.updateSchema(schema.id, { is_public: !schema.is_public }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const generateExport = async (format: ExportFormat) => {
    if (!exportingSchema) throw new Error('No schema selected');
    return (await api.exportSchema(exportingSchema.id, format)).sql;
  };

  if (authLoading || !isAuthenticated || loading) {
    return (
      <div className="container mx-auto p-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map(i => (
            <Card key={i} className="animate-pulse">
              <CardHeader>
                <div className="h-6 w-3/4 rounded bg-gray-200 dark:bg-gray-700" />
                <div className="mt-2 h-4 w-1/2 rounded bg-gray-200 dark:bg-gray-700" />
              </CardHeader>
              <CardContent>
                <div className="h-20 rounded bg-gray-200 dark:bg-gray-700" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">My Schemas</h1>
          <p className="mt-1 text-muted-foreground">Manage and export your database schemas</p>
        </div>
        <Button asChild>
          <Link href="/">Create New Schema</Link>
        </Button>
      </div>

      {error && (
        <div className="mb-6 rounded-lg bg-red-100 p-4 text-red-600 dark:bg-red-900/20 dark:text-red-400">
          {error}
          <button onClick={() => setError('')} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {schemas.length === 0 ? (
        <Card className="py-12 text-center">
          <CardContent>
            <p className="mb-4 text-muted-foreground">You don&apos;t have any schemas yet</p>
            <Button asChild>
              <Link href="/">Create Your First Schema</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {schemas.map(schema => (
            <Card key={schema.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-xl" title={schema.name}>
                      <Link href={`/?schema=${schema.id}`} className="hover:underline">{schema.name}</Link>
                    </CardTitle>
                    <CardDescription>
                      {schema.data.tables?.length || 0} tables
                      {schema.is_public && <span className="ml-2 text-green-600 dark:text-green-400">Public</span>}
                    </CardDescription>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" aria-label="Schema actions">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => router.push(`/?schema=${schema.id}`)}>
                        Open in Editor
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => {
                          setRenamingSchema(schema);
                          setNewName(schema.name);
                        }}
                      >
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => togglePublic(schema)}>
                        {schema.is_public ? 'Make Private' : 'Make Public'}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setExportingSchema(schema)}>Export SQL</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-red-600 dark:text-red-400"
                        onClick={() => setDeletingSchema(schema)}
                      >
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <p className="line-clamp-3 text-sm text-muted-foreground">
                  Tables: {schema.data.tables?.map(t => t.name).join(', ') || 'None'}
                </p>
              </CardContent>
              <CardFooter className="text-xs text-muted-foreground">
                Updated {new Date(schema.updated_at).toLocaleString()}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <ExportDialog
        open={!!exportingSchema}
        onOpenChange={(open) => !open && setExportingSchema(null)}
        schemaName={exportingSchema?.name}
        generate={generateExport}
      />

      <Dialog open={!!deletingSchema} onOpenChange={(open) => !open && setDeletingSchema(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Schema</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete &quot;{deletingSchema?.name}&quot;? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingSchema(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting...' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!renamingSchema} onOpenChange={(open) => !open && setRenamingSchema(null)}>
        <DialogContent>
          <form onSubmit={handleRename} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Rename Schema</DialogTitle>
            </DialogHeader>
            <div>
              <label htmlFor="rename" className="text-sm font-medium">New Name</label>
              <Input
                id="rename"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="mt-1"
                placeholder="Enter new name"
                maxLength={128}
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenamingSchema(null)}>Cancel</Button>
              <Button type="submit" disabled={renaming || !newName.trim()}>
                {renaming ? 'Renaming...' : 'Rename'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
