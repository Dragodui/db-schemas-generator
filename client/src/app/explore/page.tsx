'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Schema } from '@/lib/api';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

export default function ExplorePage() {
  const [schemas, setSchemas] = useState<Schema[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getPublicSchemas()
      .then(data => setSchemas(data ?? []))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load schemas'));
  }, []);

  return (
    <div className="container mx-auto p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Public Schemas</h1>
        <p className="mt-1 text-muted-foreground">Schemas shared by the community. Open one to view or export it.</p>
      </div>

      {error && <div className="mb-6 rounded-lg bg-red-100 p-4 text-red-600 dark:bg-red-900/20 dark:text-red-400">{error}</div>}

      {!schemas && !error && <p className="text-muted-foreground">Loading...</p>}

      {schemas && schemas.length === 0 && (
        <Card className="py-12 text-center">
          <CardContent>
            <p className="text-muted-foreground">No public schemas yet.</p>
          </CardContent>
        </Card>
      )}

      {schemas && schemas.length > 0 && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {schemas.map(schema => (
            <Link key={schema.id} href={`/?schema=${schema.id}`} className="group">
              <Card className="flex h-full flex-col transition-shadow group-hover:shadow-md">
                <CardHeader>
                  <CardTitle className="truncate text-xl" title={schema.name}>{schema.name}</CardTitle>
                  <CardDescription>{schema.data.tables?.length || 0} tables</CardDescription>
                </CardHeader>
                <CardContent className="flex-1">
                  <p className="line-clamp-3 text-sm text-muted-foreground">
                    {schema.data.tables?.map(t => t.name).join(', ') || 'None'}
                  </p>
                </CardContent>
                <CardFooter className="text-xs text-muted-foreground">
                  Updated {new Date(schema.updated_at).toLocaleDateString()}
                </CardFooter>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
