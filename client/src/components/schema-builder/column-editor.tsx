'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import {
  baseType,
  Column,
  COLUMN_TYPES,
  DECIMAL_TYPES,
  ENUM_TYPES,
  INTEGER_TYPES,
  LENGTH_TYPES,
  TypeDialect,
} from '@/lib/types';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

interface ColumnEditorProps {
  column: Column;
  index: number;
  dialect: TypeDialect;
  duplicateName: boolean;
  onUpdate: (index: number, column: Column) => void;
  onDelete: (index: number) => void;
}

function Flag({
  label,
  title,
  active,
  disabled,
  onClick,
}: {
  label: string;
  title: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors',
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-input text-muted-foreground hover:bg-muted',
        disabled && 'cursor-not-allowed opacity-40 hover:bg-transparent'
      )}
    >
      {label}
    </button>
  );
}

function numberOrUndefined(value: string) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export const ColumnEditor: React.FC<ColumnEditorProps> = ({
  column,
  index,
  dialect,
  duplicateName,
  onUpdate,
  onDelete,
}) => {
  const type = baseType(column.type);
  const types = COLUMN_TYPES[dialect];
  const typeInList = types.includes(type);
  const isInteger = INTEGER_TYPES.has(type);

  const update = (changes: Partial<Column>) => onUpdate(index, { ...column, ...changes });

  const changeType = (newType: string) => {
    const changes: Partial<Column> = { type: newType };
    if (!INTEGER_TYPES.has(newType)) changes.autoIncrement = false;
    if (!LENGTH_TYPES.has(newType)) changes.length = undefined;
    if (!DECIMAL_TYPES.has(newType)) {
      changes.precision = undefined;
      changes.scale = undefined;
    }
    if (!ENUM_TYPES.has(newType)) changes.enumValues = undefined;
    update(changes);
  };

  return (
    <div className="space-y-1.5 rounded-md border bg-muted/30 p-2">
      <div className="flex items-center gap-1.5">
        <Input
          value={column.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="column_name"
          aria-label="Column name"
          aria-invalid={!column.name.trim() || duplicateName}
          className="h-8 min-w-0 flex-1 font-mono text-xs"
        />
        <Select value={typeInList ? type : column.type} onValueChange={changeType}>
          <SelectTrigger className="h-8 w-[136px] shrink-0 text-xs" aria-label="Column type">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {!typeInList && column.type && <SelectItem value={column.type}>{column.type}</SelectItem>}
            {types.map((t) => (
              <SelectItem key={t} value={t} className="text-xs">
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
          onClick={() => onDelete(index)}
          aria-label="Delete column"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Flag
          label="PK"
          title="Primary key"
          active={!!column.primaryKey}
          onClick={() => update({ primaryKey: !column.primaryKey, notNull: !column.primaryKey || column.notNull })}
        />
        <Flag
          label="NN"
          title="Not null"
          active={!!column.notNull || !!column.primaryKey}
          disabled={!!column.primaryKey}
          onClick={() => update({ notNull: !column.notNull })}
        />
        <Flag label="UQ" title="Unique" active={!!column.unique} onClick={() => update({ unique: !column.unique })} />
        <Flag
          label="AI"
          title={isInteger ? 'Auto increment' : 'Auto increment (integer types only)'}
          active={!!column.autoIncrement}
          disabled={!isInteger}
          onClick={() => update({ autoIncrement: !column.autoIncrement })}
        />

        {LENGTH_TYPES.has(type) && (
          <Input
            type="number"
            min={1}
            value={column.length ?? ''}
            onChange={(e) => update({ length: numberOrUndefined(e.target.value) })}
            placeholder="length"
            aria-label="Length"
            className="h-6 w-20 px-1.5 text-xs"
          />
        )}
        {DECIMAL_TYPES.has(type) && (
          <>
            <Input
              type="number"
              min={1}
              value={column.precision ?? ''}
              onChange={(e) => update({ precision: numberOrUndefined(e.target.value) })}
              placeholder="precision"
              aria-label="Precision"
              className="h-6 w-20 px-1.5 text-xs"
            />
            <Input
              type="number"
              min={0}
              value={column.scale ?? ''}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                update({ scale: Number.isFinite(n) && n >= 0 ? n : undefined });
              }}
              placeholder="scale"
              aria-label="Scale"
              className="h-6 w-16 px-1.5 text-xs"
            />
          </>
        )}
        <Input
          value={column.default == null ? '' : String(column.default)}
          onChange={(e) => update({ default: e.target.value === '' ? undefined : e.target.value })}
          placeholder="default"
          aria-label="Default value"
          disabled={!!column.autoIncrement}
          className="h-6 min-w-[80px] flex-1 px-1.5 font-mono text-xs"
        />
      </div>

      {ENUM_TYPES.has(type) && (
        <Input
          value={column.enumValues?.join(', ') ?? ''}
          onChange={(e) =>
            update({ enumValues: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })
          }
          placeholder="allowed values, comma separated"
          aria-label="Allowed values"
          aria-invalid={!column.enumValues?.length}
          className="h-7 text-xs"
        />
      )}
    </div>
  );
};

export default ColumnEditor;
