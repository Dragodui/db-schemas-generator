'use client';

import React, { useState } from 'react';
import { Database, Plus, Sparkles, Table as TableIcon } from 'lucide-react';
import { Column, JSONSchema, Table, TABLE_COLORS, TypeDialect } from '@/lib/types';
import * as ops from '@/lib/schema-ops';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TableEditor } from './table-editor';

interface SchemaBuilderProps {
  schema: JSONSchema | null;
  onSchemaChange: (schema: JSONSchema) => void;
}

type TemplateKey = 'basic' | 'empty' | 'users' | 'posts';

const TEMPLATES: Record<TemplateKey, { label: string; name: string; columns: (d: TypeDialect) => Column[] }> = {
  basic: {
    label: 'Basic (id + timestamps)',
    name: 'table',
    columns: (d) => [
      { name: 'id', type: d === 'mysql' ? 'INT' : 'INTEGER', primaryKey: true, notNull: true, autoIncrement: true },
      { name: 'created_at', type: 'TIMESTAMP', notNull: true, default: 'CURRENT_TIMESTAMP' },
      { name: 'updated_at', type: 'TIMESTAMP', notNull: true, default: 'CURRENT_TIMESTAMP' },
    ],
  },
  empty: {
    label: 'Only id',
    name: 'table',
    columns: (d) => [
      { name: 'id', type: d === 'mysql' ? 'INT' : 'INTEGER', primaryKey: true, notNull: true, autoIncrement: true },
    ],
  },
  users: {
    label: 'Users',
    name: 'users',
    columns: (d) => [
      { name: 'id', type: d === 'mysql' ? 'INT' : 'INTEGER', primaryKey: true, notNull: true, autoIncrement: true },
      { name: 'email', type: 'VARCHAR', length: 255, notNull: true, unique: true },
      { name: 'password_hash', type: 'VARCHAR', length: 255, notNull: true },
      { name: 'name', type: 'VARCHAR', length: 100, notNull: true },
      { name: 'created_at', type: 'TIMESTAMP', notNull: true, default: 'CURRENT_TIMESTAMP' },
    ],
  },
  posts: {
    label: 'Posts',
    name: 'posts',
    columns: (d) => [
      { name: 'id', type: d === 'mysql' ? 'INT' : 'INTEGER', primaryKey: true, notNull: true, autoIncrement: true },
      { name: 'user_id', type: d === 'mysql' ? 'INT' : 'INTEGER', notNull: true },
      { name: 'title', type: 'VARCHAR', length: 200, notNull: true },
      { name: 'content', type: 'TEXT' },
      { name: 'published', type: 'BOOLEAN', notNull: true, default: false },
      { name: 'created_at', type: 'TIMESTAMP', notNull: true, default: 'CURRENT_TIMESTAMP' },
    ],
  },
};

function makeTable(schema: JSONSchema | null, key: TemplateKey, dialect: TypeDialect, name?: string): Table {
  const template = TEMPLATES[key];
  const count = schema?.tables.length ?? 0;
  const table: Table = {
    name: name?.trim() || ops.uniqueTableName(schema, template.name === 'table' ? `table_${count + 1}` : template.name),
    columns: template.columns(dialect),
    foreignKeys: [],
    engine: dialect,
    color: TABLE_COLORS[count % TABLE_COLORS.length].value,
  };
  // Link the posts template to an existing users table.
  if (key === 'posts' && schema?.tables.some(t => t.name === 'users' && t.columns.some(c => c.name === 'id'))) {
    table.foreignKeys = [{ column: 'user_id', references: { table: 'users', column: 'id' }, relationType: 'n:1', onDelete: 'CASCADE' }];
  }
  return table;
}

export const SchemaBuilder: React.FC<SchemaBuilderProps> = ({ schema, onSchemaChange }) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [template, setTemplate] = useState<TemplateKey>('basic');
  const [dialect, setDialect] = useState<TypeDialect>('postgresql');

  const tables = schema?.tables ?? [];
  const current: JSONSchema = schema ?? { tables: [] };
  const nameTaken = !!newTableName.trim() && tables.some(t => t.name === newTableName.trim());

  const addTable = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (nameTaken) return;
    onSchemaChange(ops.addTable(schema, makeTable(schema, template, dialect, newTableName)));
    setDialogOpen(false);
    setNewTableName('');
  };

  const nameCounts = new Map<string, number>();
  tables.forEach(t => nameCounts.set(t.name, (nameCounts.get(t.name) ?? 0) + 1));

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b p-3">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold">Tables</span>
          <span className="text-xs text-muted-foreground">({tables.length})</span>
        </div>
        <Button size="sm" className="h-8" onClick={() => setDialogOpen(true)}>
          <Plus className="mr-1 h-4 w-4" />
          Add table
        </Button>
      </div>

      <div className="flex-1 space-y-2 overflow-auto p-3">
        {tables.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <TableIcon className="h-6 w-6 text-muted-foreground" />
            </div>
            <h3 className="mb-1 font-medium">No tables yet</h3>
            <p className="mb-4 max-w-xs text-sm text-muted-foreground">
              Add tables here, then connect columns on the diagram to create relations.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="mr-1 h-4 w-4" />
                Add table
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  let s = ops.addTable(schema, makeTable(schema, 'users', dialect));
                  s = ops.addTable(s, makeTable(s, 'posts', dialect));
                  onSchemaChange(s);
                }}
              >
                <Sparkles className="mr-1 h-4 w-4" />
                users + posts
              </Button>
            </div>
          </div>
        ) : (
          tables.map((table, index) => (
            <TableEditor
              key={index}
              table={table}
              tableIndex={index}
              allTables={tables}
              duplicateName={(nameCounts.get(table.name) ?? 0) > 1}
              defaultOpen={index === tables.length - 1}
              onUpdate={(i, t) => onSchemaChange(ops.updateTable(current, i, t))}
              onRename={(i, name) => onSchemaChange(ops.renameTable(current, i, name))}
              onUpdateColumn={(ti, ci, c) => onSchemaChange(ops.updateColumn(current, ti, ci, c))}
              onDeleteColumn={(ti, ci) => onSchemaChange(ops.deleteColumn(current, ti, ci))}
              onDelete={(i) => onSchemaChange(ops.deleteTable(current, i))}
            />
          ))
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <form onSubmit={addTable} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Add table</DialogTitle>
              <DialogDescription>Start from a template and edit the columns afterwards.</DialogDescription>
            </DialogHeader>

            <div>
              <label className="mb-1.5 block text-sm font-medium" htmlFor="new-table-name">Table name</label>
              <Input
                id="new-table-name"
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                placeholder={makeTable(schema, template, dialect).name}
                className="font-mono"
                autoFocus
                aria-invalid={nameTaken}
              />
              {nameTaken && <p className="mt-1 text-xs text-red-500">A table with this name already exists</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-sm font-medium">Template</label>
                <Select value={template} onValueChange={(v) => setTemplate(v as TemplateKey)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(TEMPLATES) as TemplateKey[]).map(k => (
                      <SelectItem key={k} value={k}>{TEMPLATES[k].label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium">Column types</label>
                <Select value={dialect} onValueChange={(v) => setDialect(v as TypeDialect)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="postgresql">PostgreSQL</SelectItem>
                    <SelectItem value="mysql">MySQL</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="rounded-lg bg-muted/50 p-3 font-mono text-xs">
              {TEMPLATES[template].columns(dialect).map((col) => (
                <div key={col.name} className="flex gap-2">
                  <span className="text-primary">{col.name}</span>
                  <span className="text-muted-foreground">{col.type}</span>
                  {col.primaryKey && <span className="text-amber-600">PK</span>}
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={nameTaken}>
                <Plus className="mr-1 h-4 w-4" />
                Add table
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SchemaBuilder;
