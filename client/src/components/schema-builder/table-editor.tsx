'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Key, Link as LinkIcon, Plus, Trash2 } from 'lucide-react';
import {
  Column,
  DEFAULT_TABLE_COLOR,
  ForeignKey,
  REFERENTIAL_ACTIONS,
  ReferentialAction,
  RELATION_TYPES,
  RelationType,
  Table,
  TABLE_COLORS,
  TypeDialect,
} from '@/lib/types';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ColumnEditor } from './column-editor';
import { cn } from '@/lib/utils';

const NONE = '__none__';

export function tableDialect(table: Table): TypeDialect {
  return table.engine === 'mysql' ? 'mysql' : 'postgresql';
}

interface TableEditorProps {
  table: Table;
  tableIndex: number;
  allTables: Table[];
  duplicateName: boolean;
  defaultOpen?: boolean;
  onUpdate: (index: number, table: Table) => void;
  /** Updates a column; renames also update foreign keys that use it. */
  onUpdateColumn: (tableIndex: number, columnIndex: number, column: Column) => void;
  onDeleteColumn: (tableIndex: number, columnIndex: number) => void;
  onRename: (index: number, newName: string) => void;
  onDelete: (index: number) => void;
}

export const TableEditor: React.FC<TableEditorProps> = ({
  table,
  tableIndex,
  allTables,
  duplicateName,
  defaultOpen = true,
  onUpdate,
  onUpdateColumn,
  onDeleteColumn,
  onRename,
  onDelete,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const dialect = tableDialect(table);
  const color = table.color || DEFAULT_TABLE_COLOR;
  const foreignKeys = table.foreignKeys ?? [];

  const updateTable = (updates: Partial<Table>) => onUpdate(tableIndex, { ...table, ...updates });

  const addColumn = () => {
    const newColumn: Column = { name: `column_${table.columns.length + 1}`, type: dialect === 'mysql' ? 'INT' : 'INTEGER' };
    updateTable({ columns: [...table.columns, newColumn] });
  };

  const addForeignKey = () => {
    const candidate = allTables.find((t, i) => i !== tableIndex) ?? table;
    const refColumn = candidate.columns.find(c => c.primaryKey) ?? candidate.columns[0];
    const newFk: ForeignKey = {
      column: table.columns.find(c => !c.primaryKey)?.name ?? table.columns[0]?.name ?? '',
      references: { table: candidate.name, column: refColumn?.name ?? '' },
      relationType: 'n:1',
    };
    updateTable({ foreignKeys: [...foreignKeys, newFk] });
  };

  const updateForeignKey = (fkIndex: number, fk: ForeignKey) => {
    updateTable({ foreignKeys: foreignKeys.map((f, i) => (i === fkIndex ? fk : f)) });
  };

  const deleteForeignKey = (fkIndex: number) => {
    updateTable({ foreignKeys: foreignKeys.filter((_, i) => i !== fkIndex) });
  };

  const pkCount = table.columns.filter(c => c.primaryKey).length;
  const columnNames = table.columns.map(c => c.name);

  return (
    <div className="rounded-lg border bg-card shadow-sm" style={{ borderLeft: `4px solid ${color}` }}>
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <div className="flex items-center gap-1 p-2">
          <CollapsibleTrigger asChild>
            <button className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-1 text-left hover:bg-muted/50">
              {isOpen ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <span className={cn('truncate font-semibold', !table.name && 'italic text-muted-foreground')}>
                {table.name || 'unnamed'}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{table.columns.length} cols</span>
              {pkCount > 0 && <Key className="h-3 w-3 shrink-0 text-amber-500" aria-label={`${pkCount} primary key columns`} />}
              {foreignKeys.length > 0 && (
                <span className="flex shrink-0 items-center gap-0.5 text-xs text-blue-600">
                  <LinkIcon className="h-3 w-3" />
                  {foreignKeys.length}
                </span>
              )}
            </button>
          </CollapsibleTrigger>
          {confirmDelete ? (
            <div className="flex shrink-0 items-center gap-1">
              <Button variant="destructive" size="sm" className="h-7 px-2 text-xs" onClick={() => onDelete(tableIndex)}>
                Delete
              </Button>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete table ${table.name}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>

        <CollapsibleContent>
          <div className="space-y-3 px-3 pb-3">
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Table name</label>
                <Input
                  value={table.name}
                  onChange={(e) => onRename(tableIndex, e.target.value)}
                  placeholder="table_name"
                  aria-invalid={!table.name.trim() || duplicateName}
                  className="h-8 font-mono text-sm"
                />
                {duplicateName && <p className="mt-1 text-xs text-red-500">Another table has this name</p>}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Types</label>
                <Select value={dialect} onValueChange={(v) => updateTable({ engine: v })}>
                  <SelectTrigger className="h-8 w-[118px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="postgresql">PostgreSQL</SelectItem>
                    <SelectItem value="mysql">MySQL</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Color</span>
              {TABLE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.name}
                  aria-label={`Color ${c.name}`}
                  onClick={() => updateTable({ color: c.value })}
                  className={cn(
                    'h-4 w-4 rounded-full transition-transform hover:scale-125',
                    color === c.value && 'ring-2 ring-foreground ring-offset-1'
                  )}
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-medium">Columns</h4>
                <Button variant="outline" size="sm" onClick={addColumn} className="h-7 text-xs">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Column
                </Button>
              </div>
              {table.columns.length === 0 ? (
                <div className="rounded-lg border-2 border-dashed py-4 text-center text-xs text-muted-foreground">
                  No columns yet
                </div>
              ) : (
                table.columns.map((column, idx) => (
                  <ColumnEditor
                    key={idx}
                    column={column}
                    index={idx}
                    dialect={dialect}
                    duplicateName={!!column.name && columnNames.indexOf(column.name) !== idx}
                    onUpdate={(i, c) => onUpdateColumn(tableIndex, i, c)}
                    onDelete={(i) => onDeleteColumn(tableIndex, i)}
                  />
                ))
              )}
            </div>

            <div className="space-y-1.5 border-t pt-2">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1 text-sm font-medium">
                  <LinkIcon className="h-3.5 w-3.5" />
                  Foreign keys
                </h4>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={addForeignKey}
                  className="h-7 text-xs"
                  disabled={table.columns.length === 0}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  FK
                </Button>
              </div>
              {foreignKeys.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  None. Add one here or drag from a column dot to another table on the diagram.
                </p>
              ) : (
                foreignKeys.map((fk, fkIdx) => (
                  <ForeignKeyEditor
                    key={fkIdx}
                    fk={fk}
                    index={fkIdx}
                    columns={table.columns}
                    allTables={allTables}
                    onUpdate={updateForeignKey}
                    onDelete={deleteForeignKey}
                  />
                ))
              )}
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};

interface ForeignKeyEditorProps {
  fk: ForeignKey;
  index: number;
  columns: Column[];
  allTables: Table[];
  onUpdate: (index: number, fk: ForeignKey) => void;
  onDelete: (index: number) => void;
}

const ForeignKeyEditor: React.FC<ForeignKeyEditorProps> = ({ fk, index, columns, allTables, onUpdate, onDelete }) => {
  const refTable = allTables.find(t => t.name === fk.references.table);
  const refColumns = refTable?.columns ?? [];
  const broken =
    !columns.some(c => c.name === fk.column) || !refTable || !refColumns.some(c => c.name === fk.references.column);

  return (
    <div
      className={cn(
        'space-y-1.5 rounded-md border p-2',
        broken ? 'border-red-300 bg-red-50 dark:bg-red-950/20' : 'bg-blue-50/60 dark:bg-blue-950/20'
      )}
    >
      <div className="flex items-center gap-1">
        <Select value={fk.column || undefined} onValueChange={(v) => onUpdate(index, { ...fk, column: v })}>
          <SelectTrigger className="h-7 min-w-0 flex-1 text-xs" aria-label="Column">
            <SelectValue placeholder="column" />
          </SelectTrigger>
          <SelectContent>
            {columns.filter(c => c.name).map(c => (
              <SelectItem key={c.name} value={c.name} className="text-xs">{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">→</span>
        <Select
          value={fk.references.table || undefined}
          onValueChange={(v) => {
            const target = allTables.find(t => t.name === v);
            const pk = target?.columns.find(c => c.primaryKey) ?? target?.columns[0];
            onUpdate(index, { ...fk, references: { table: v, column: pk?.name ?? '' } });
          }}
        >
          <SelectTrigger className="h-7 min-w-0 flex-1 text-xs" aria-label="Referenced table">
            <SelectValue placeholder="table" />
          </SelectTrigger>
          <SelectContent>
            {allTables.filter(t => t.name).map(t => (
              <SelectItem key={t.name} value={t.name} className="text-xs">{t.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">.</span>
        <Select
          value={fk.references.column || undefined}
          onValueChange={(v) => onUpdate(index, { ...fk, references: { ...fk.references, column: v } })}
          disabled={!refTable}
        >
          <SelectTrigger className="h-7 min-w-0 flex-1 text-xs" aria-label="Referenced column">
            <SelectValue placeholder="column" />
          </SelectTrigger>
          <SelectContent>
            {refColumns.filter(c => c.name).map(c => (
              <SelectItem key={c.name} value={c.name} className="text-xs">{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
          onClick={() => onDelete(index)}
          aria-label="Delete foreign key"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="flex items-center gap-1">
        <Select
          value={fk.relationType ?? 'n:1'}
          onValueChange={(v) => onUpdate(index, { ...fk, relationType: v as RelationType })}
        >
          <SelectTrigger className="h-7 w-[92px] text-xs" aria-label="Relation type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RELATION_TYPES.map(r => (
              <SelectItem key={r.value} value={r.value} className="text-xs">
                {r.value} <span className="text-muted-foreground">{r.label}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ActionSelect label="on delete" value={fk.onDelete} onChange={(v) => onUpdate(index, { ...fk, onDelete: v })} />
        <ActionSelect label="on update" value={fk.onUpdate} onChange={(v) => onUpdate(index, { ...fk, onUpdate: v })} />
      </div>
      {broken && <p className="text-xs text-red-500">Pick existing columns on both sides</p>}
    </div>
  );
};

function ActionSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value?: ReferentialAction;
  onChange: (v: ReferentialAction | undefined) => void;
}) {
  return (
    <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? undefined : (v as ReferentialAction))}>
      <SelectTrigger className="h-7 min-w-0 flex-1 text-xs" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE} className="text-xs text-muted-foreground">{label}: default</SelectItem>
        {REFERENTIAL_ACTIONS.map(a => (
          <SelectItem key={a} value={a} className="text-xs">{label}: {a}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default TableEditor;
