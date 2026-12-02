// Pure helpers that edit a schema and keep foreign keys consistent.

import { Column, ForeignKey, JSONSchema, Table } from './types';

function mapTables(schema: JSONSchema, fn: (table: Table, index: number) => Table): JSONSchema {
  return { ...schema, tables: schema.tables.map(fn) };
}

export function addTable(schema: JSONSchema | null, table: Table): JSONSchema {
  return { tables: [...(schema?.tables ?? []), table] };
}

export function updateTable(schema: JSONSchema, index: number, table: Table): JSONSchema {
  return mapTables(schema, (t, i) => (i === index ? table : t));
}

/** Renames a table and every foreign key that references it. */
export function renameTable(schema: JSONSchema, index: number, newName: string): JSONSchema {
  const oldName = schema.tables[index]?.name;
  return mapTables(schema, (t, i) => {
    const table = i === index ? { ...t, name: newName } : t;
    if (!oldName || !table.foreignKeys?.some(fk => fk.references.table === oldName)) return table;
    return {
      ...table,
      foreignKeys: table.foreignKeys.map(fk =>
        fk.references.table === oldName ? { ...fk, references: { ...fk.references, table: newName } } : fk
      ),
    };
  });
}

/** Deletes a table and all foreign keys pointing at it. */
export function deleteTable(schema: JSONSchema, index: number): JSONSchema {
  const name = schema.tables[index]?.name;
  return {
    ...schema,
    tables: schema.tables
      .filter((_, i) => i !== index)
      .map(t =>
        t.foreignKeys?.some(fk => fk.references.table === name)
          ? { ...t, foreignKeys: t.foreignKeys.filter(fk => fk.references.table !== name) }
          : t
      ),
  };
}

/** Updates a column; a rename is carried over to foreign keys on both sides. */
export function updateColumn(schema: JSONSchema, tableIndex: number, columnIndex: number, column: Column): JSONSchema {
  const table = schema.tables[tableIndex];
  const oldName = table?.columns[columnIndex]?.name;
  const renamed = oldName !== undefined && oldName !== column.name && oldName !== '';

  return mapTables(schema, (t, i) => {
    let next = t;
    if (i === tableIndex) {
      next = { ...t, columns: t.columns.map((c, j) => (j === columnIndex ? column : c)) };
      if (renamed && next.foreignKeys) {
        next = {
          ...next,
          foreignKeys: next.foreignKeys.map(fk => (fk.column === oldName ? { ...fk, column: column.name } : fk)),
        };
      }
    }
    if (renamed && next.foreignKeys?.some(fk => fk.references.table === table.name && fk.references.column === oldName)) {
      next = {
        ...next,
        foreignKeys: next.foreignKeys!.map(fk =>
          fk.references.table === table.name && fk.references.column === oldName
            ? { ...fk, references: { ...fk.references, column: column.name } }
            : fk
        ),
      };
    }
    return next;
  });
}

/** Deletes a column and foreign keys that use it. */
export function deleteColumn(schema: JSONSchema, tableIndex: number, columnIndex: number): JSONSchema {
  const table = schema.tables[tableIndex];
  const name = table?.columns[columnIndex]?.name;
  return mapTables(schema, (t, i) => {
    let next = t;
    if (i === tableIndex) {
      next = {
        ...t,
        columns: t.columns.filter((_, j) => j !== columnIndex),
        foreignKeys: t.foreignKeys?.filter(fk => fk.column !== name),
      };
    }
    if (next.foreignKeys?.some(fk => fk.references.table === table.name && fk.references.column === name)) {
      next = {
        ...next,
        foreignKeys: next.foreignKeys.filter(fk => !(fk.references.table === table.name && fk.references.column === name)),
      };
    }
    return next;
  });
}

/** Adds a foreign key unless an identical one exists. */
export function addForeignKey(schema: JSONSchema, tableName: string, fk: ForeignKey): JSONSchema {
  return mapTables(schema, t => {
    if (t.name !== tableName) return t;
    const existing = t.foreignKeys ?? [];
    const duplicate = existing.some(
      f => f.column === fk.column && f.references.table === fk.references.table && f.references.column === fk.references.column
    );
    return duplicate ? t : { ...t, foreignKeys: [...existing, fk] };
  });
}

export function removeForeignKey(schema: JSONSchema, tableName: string, fkIndex: number): JSONSchema {
  return mapTables(schema, t =>
    t.name === tableName ? { ...t, foreignKeys: (t.foreignKeys ?? []).filter((_, i) => i !== fkIndex) } : t
  );
}

export function updateForeignKey(schema: JSONSchema, tableName: string, fkIndex: number, fk: ForeignKey): JSONSchema {
  return mapTables(schema, t =>
    t.name === tableName ? { ...t, foreignKeys: (t.foreignKeys ?? []).map((f, i) => (i === fkIndex ? fk : f)) } : t
  );
}

export function setTableColor(schema: JSONSchema, tableName: string, color: string): JSONSchema {
  return mapTables(schema, t => (t.name === tableName ? { ...t, color } : t));
}

/** A table name not used yet, e.g. "table_3". */
export function uniqueTableName(schema: JSONSchema | null, base: string): string {
  const names = new Set(schema?.tables.map(t => t.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) {
    if (!names.has(`${base}_${i}`)) return `${base}_${i}`;
  }
}
