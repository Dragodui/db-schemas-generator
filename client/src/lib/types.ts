// Schema JSON format shared by the editor, the API and the exporter.

export type ExportFormat = 'postgres' | 'mysql' | 'mongo';

export const EXPORT_FORMATS: { value: ExportFormat; label: string; ext: string }[] = [
  { value: 'postgres', label: 'PostgreSQL', ext: 'sql' },
  { value: 'mysql', label: 'MySQL', ext: 'sql' },
  { value: 'mongo', label: 'MongoDB', ext: 'js' },
];

export interface Column {
  name: string;
  /** SQL type, e.g. "INTEGER", "VARCHAR", "VARCHAR(50)", "DECIMAL(10,2)", "ENUM". */
  type: string;
  length?: number;
  precision?: number;
  scale?: number;
  primaryKey?: boolean;
  notNull?: boolean;
  unique?: boolean;
  default?: string | number | boolean | null;
  autoIncrement?: boolean;
  /** Allowed values for ENUM / SET columns. */
  enumValues?: string[];
}

export type ReferentialAction = 'CASCADE' | 'SET NULL' | 'SET DEFAULT' | 'RESTRICT' | 'NO ACTION';

export const REFERENTIAL_ACTIONS: ReferentialAction[] = ['CASCADE', 'SET NULL', 'SET DEFAULT', 'RESTRICT', 'NO ACTION'];

/** Cardinality shown on the diagram (does not change the generated SQL). */
export type RelationType = '1:1' | '1:n' | 'n:1' | 'n:m';

export const RELATION_TYPES: { value: RelationType; label: string }[] = [
  { value: '1:1', label: 'One to One' },
  { value: '1:n', label: 'One to Many' },
  { value: 'n:1', label: 'Many to One' },
  { value: 'n:m', label: 'Many to Many' },
];

export interface ForeignKey {
  column: string;
  references: {
    table: string;
    column: string;
  };
  relationType?: RelationType;
  onDelete?: ReferentialAction;
  onUpdate?: ReferentialAction;
}

/** Type list offered in the builder for a table. */
export type TypeDialect = 'postgresql' | 'mysql';

export const COLUMN_TYPES: Record<TypeDialect, string[]> = {
  postgresql: [
    'SMALLINT', 'INTEGER', 'BIGINT', 'SERIAL', 'BIGSERIAL',
    'DECIMAL', 'NUMERIC', 'REAL', 'DOUBLE PRECISION',
    'BOOLEAN',
    'DATE', 'TIME', 'TIMESTAMP', 'TIMESTAMPTZ', 'INTERVAL',
    'CHAR', 'VARCHAR', 'TEXT',
    'JSON', 'JSONB', 'UUID', 'BYTEA', 'ENUM',
  ],
  mysql: [
    'TINYINT', 'SMALLINT', 'MEDIUMINT', 'INT', 'BIGINT',
    'DECIMAL', 'FLOAT', 'DOUBLE',
    'BOOLEAN',
    'DATE', 'TIME', 'DATETIME', 'TIMESTAMP', 'YEAR',
    'CHAR', 'VARCHAR', 'TINYTEXT', 'TEXT', 'MEDIUMTEXT', 'LONGTEXT',
    'BINARY', 'VARBINARY', 'BLOB', 'LONGBLOB',
    'JSON', 'ENUM', 'SET',
  ],
};

/** Types whose size is given by "length". */
export const LENGTH_TYPES = new Set(['CHAR', 'VARCHAR', 'BINARY', 'VARBINARY']);
/** Types with precision and scale. */
export const DECIMAL_TYPES = new Set(['DECIMAL', 'NUMERIC']);
/** Types with a list of allowed values. */
export const ENUM_TYPES = new Set(['ENUM', 'SET']);
/** Integer types that may auto-increment. */
export const INTEGER_TYPES = new Set(['TINYINT', 'SMALLINT', 'MEDIUMINT', 'INT', 'INTEGER', 'BIGINT', 'SERIAL', 'BIGSERIAL', 'SMALLSERIAL']);

export const TABLE_COLORS = [
  { name: 'Indigo', value: '#6366f1' },
  { name: 'Blue', value: '#3b82f6' },
  { name: 'Green', value: '#22c55e' },
  { name: 'Yellow', value: '#eab308' },
  { name: 'Orange', value: '#f97316' },
  { name: 'Red', value: '#ef4444' },
  { name: 'Pink', value: '#ec4899' },
  { name: 'Purple', value: '#a855f7' },
  { name: 'Cyan', value: '#06b6d4' },
  { name: 'Slate', value: '#475569' },
] as const;

export const DEFAULT_TABLE_COLOR = TABLE_COLORS[0].value;

export interface Table {
  name: string;
  columns: Column[];
  foreignKeys?: ForeignKey[];
  /** Type list used by the builder ("postgresql" or "mysql"); MySQL engine names are also accepted. */
  engine?: string;
  /** Header color on the diagram. */
  color?: string;
}

/** Base type name without parameters, upper-cased: "varchar(50)" -> "VARCHAR". */
export function baseType(type: string): string {
  return type.replace(/\(.*$/, '').trim().toUpperCase();
}

export interface JSONSchema {
  tables: Table[];
}

/**
 * Parses and structurally checks schema JSON. Throws an Error with a
 * human-readable message when the input is not a valid schema.
 */
export function parseSchema(input: string): JSONSchema {
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch (e) {
    throw new Error(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }

  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as JSONSchema).tables)) {
    throw new Error('Schema must be an object with a "tables" array');
  }

  const schema = raw as JSONSchema;

  const tableNames = new Set<string>();
  schema.tables.forEach((table, i) => {
    if (!table || typeof table.name !== 'string' || !table.name.trim()) {
      throw new Error(`Table #${i + 1} has no name`);
    }
    if (tableNames.has(table.name)) {
      throw new Error(`Duplicate table name "${table.name}"`);
    }
    tableNames.add(table.name);

    if (!Array.isArray(table.columns) || table.columns.length === 0) {
      throw new Error(`Table "${table.name}" has no columns`);
    }
    const columnNames = new Set<string>();
    table.columns.forEach((col, j) => {
      if (!col || typeof col.name !== 'string' || !col.name.trim()) {
        throw new Error(`Table "${table.name}": column #${j + 1} has no name`);
      }
      if (typeof col.type !== 'string' || !col.type.trim()) {
        throw new Error(`Table "${table.name}": column "${col.name}" has no type`);
      }
      if (columnNames.has(col.name)) {
        throw new Error(`Table "${table.name}": duplicate column "${col.name}"`);
      }
      columnNames.add(col.name);
    });

    if (table.foreignKeys !== undefined && !Array.isArray(table.foreignKeys)) {
      throw new Error(`Table "${table.name}": "foreignKeys" must be an array`);
    }
  });

  for (const table of schema.tables) {
    for (const fk of table.foreignKeys ?? []) {
      if (!fk?.references?.table || !fk.references.column || !fk.column) {
        throw new Error(`Table "${table.name}": foreign key needs "column" and "references.table/column"`);
      }
      if (!table.columns.some(c => c.name === fk.column)) {
        throw new Error(`Table "${table.name}": foreign key column "${fk.column}" does not exist`);
      }
      const target = schema.tables.find(t => t.name === fk.references.table);
      if (!target) {
        throw new Error(`Table "${table.name}": foreign key references unknown table "${fk.references.table}"`);
      }
      if (!target.columns.some(c => c.name === fk.references.column)) {
        throw new Error(
          `Table "${table.name}": foreign key references unknown column "${fk.references.table}.${fk.references.column}"`
        );
      }
    }
  }

  return schema;
}

/** Human-readable type label, e.g. VARCHAR(50). */
export function formatColumnType(col: Column): string {
  const type = col.type.toUpperCase();
  if (type.includes('(')) return type;
  if (col.length) return `${type}(${col.length})`;
  if (col.precision) return col.scale !== undefined ? `${type}(${col.precision},${col.scale})` : `${type}(${col.precision})`;
  return type;
}
