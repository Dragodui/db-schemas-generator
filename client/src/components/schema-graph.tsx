'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BaseEdge,
  Connection,
  ConnectionMode,
  Controls,
  Edge,
  EdgeLabelRenderer,
  EdgeProps,
  getNodesBounds,
  getSmoothStepPath,
  getViewportForBounds,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { toPng } from 'html-to-image';
import { ArrowLeftRight, KeyRound, Link2, Palette } from 'lucide-react';
import {
  DEFAULT_TABLE_COLOR,
  ForeignKey,
  formatColumnType,
  JSONSchema,
  REFERENTIAL_ACTIONS,
  ReferentialAction,
  RELATION_TYPES,
  RelationType,
  Table,
  TABLE_COLORS,
} from '@/lib/types';
import * as ops from '@/lib/schema-ops';
import { fileStem } from '@/lib/api';
import { Switch } from './ui/switch';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './ui/dropdown-menu';

type TableNodeData = {
  table: Table;
  fkColumns: string[];
  editable: boolean;
  onColorChange?: (tableName: string, color: string) => void;
};
type TableNode = Node<TableNodeData, 'table'>;

type RelationEdgeData = { relationType: RelationType; tableName: string; fkIndex: number };
type RelationEdge = Edge<RelationEdgeData, 'relation'>;

const NODE_WIDTH = 260;
const HEADER_HEIGHT = 40;
const ROW_HEIGHT = 28;
const GAP_X = 140;
const GAP_Y = 90;
const EDGE_COLOR = '#2563eb';

const nodeId = (index: number) => `table-${index}`;
// Handle ids encode the column index so any column name works.
const handleId = (columnIndex: number, kind: 'source' | 'target', side: 'left' | 'right') =>
  `c${columnIndex}-${kind}-${side}`;
const columnFromHandle = (id: string | null | undefined) => {
  const m = id?.match(/^c(\d+)-/);
  return m ? Number(m[1]) : -1;
};

function RowHandles({ index, side, connectable }: { index: number; side: 'left' | 'right'; connectable: boolean }) {
  const position = side === 'left' ? Position.Left : Position.Right;
  const cls = `!h-2.5 !w-2.5 !min-w-0 !border-2 !border-white !bg-gray-400 ${connectable ? 'hover:!bg-blue-500' : ''}`;
  return (
    <>
      <Handle type="source" position={position} id={handleId(index, 'source', side)} className={cls} isConnectable={connectable} />
      <Handle type="target" position={position} id={handleId(index, 'target', side)} className={cls} isConnectable={connectable} />
    </>
  );
}

const TableNodeView = memo(function TableNodeView({ data }: NodeProps<TableNode>) {
  const { table, fkColumns, editable, onColorChange } = data;
  const color = table.color || DEFAULT_TABLE_COLOR;
  return (
    <div
      className="rounded-lg border-2 bg-white shadow-md dark:bg-gray-900"
      style={{ width: NODE_WIDTH, borderColor: color }}
    >
      <div
        className="flex items-center justify-between gap-2 rounded-t-md px-3 font-semibold text-white"
        style={{ height: HEADER_HEIGHT, backgroundColor: color }}
        title={table.name}
      >
        <span className="truncate">{table.name || 'unnamed'}</span>
        {editable && onColorChange && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="nodrag rounded p-1 hover:bg-white/20" aria-label="Table color">
                <Palette className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="p-2" align="end">
              <div className="grid grid-cols-5 gap-1">
                {TABLE_COLORS.map((c) => (
                  <button
                    key={c.value}
                    title={c.name}
                    className="h-6 w-6 rounded-md transition-transform hover:scale-110"
                    style={{
                      backgroundColor: c.value,
                      boxShadow: color === c.value ? '0 0 0 2px white, 0 0 0 4px black' : 'none',
                    }}
                    onClick={() => onColorChange(table.name, c.value)}
                  />
                ))}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <ul>
        {table.columns.map((col, i) => (
          <li
            key={i}
            className="relative flex items-center justify-between gap-2 border-t border-gray-100 px-3 text-xs dark:border-gray-800"
            style={{ height: ROW_HEIGHT }}
          >
            <RowHandles index={i} side="left" connectable={editable} />
            <span className="flex min-w-0 items-center gap-1">
              {col.primaryKey && <KeyRound className="h-3 w-3 shrink-0 text-amber-500" aria-label="Primary key" />}
              {fkColumns.includes(col.name) && <Link2 className="h-3 w-3 shrink-0 text-blue-500" aria-label="Foreign key" />}
              <span className={`truncate ${col.primaryKey ? 'font-semibold' : ''}`} title={col.name}>
                {col.name || '—'}
              </span>
            </span>
            <span className="shrink-0 font-mono text-[10px] text-gray-500">
              {formatColumnType(col)}
              {col.notNull || col.primaryKey ? '' : '?'}
            </span>
            <RowHandles index={i} side="right" connectable={editable} />
          </li>
        ))}
      </ul>
    </div>
  );
});

function RelationEdgeView(props: EdgeProps<RelationEdge>) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, style, data, selected } = props;
  const [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  return (
    <>
      <BaseEdge path={path} markerEnd={markerEnd} style={{ ...style, strokeWidth: selected ? 2.5 : 1.5 }} />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan pointer-events-auto absolute cursor-pointer rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow"
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
        >
          {data?.relationType ?? 'n:1'}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

const nodeTypes = { table: TableNodeView };
const edgeTypes = { relation: RelationEdgeView };

function nodeHeight(table: Table) {
  return HEADER_HEIGHT + table.columns.length * ROW_HEIGHT;
}

/** Grid layout: rows of tables, each row as tall as its tallest table. */
function gridPositions(tables: Table[]) {
  const perRow = Math.max(1, Math.ceil(Math.sqrt(tables.length)));
  const positions: { x: number; y: number }[] = [];
  let y = 0;
  for (let start = 0; start < tables.length; start += perRow) {
    const row = tables.slice(start, start + perRow);
    row.forEach((_, i) => positions.push({ x: i * (NODE_WIDTH + GAP_X), y }));
    y += Math.max(...row.map(nodeHeight)) + GAP_Y;
  }
  return positions;
}

/** Chooses which sides an edge leaves and enters so it does not wrap around tables. */
function edgeSides(sourceX: number, targetX: number): { source: 'left' | 'right'; target: 'left' | 'right' } {
  if (Math.abs(sourceX - targetX) < NODE_WIDTH / 2) return { source: 'right', target: 'right' };
  return sourceX < targetX ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' };
}

function buildEdges(schema: JSONSchema, positions: Map<string, { x: number }>): RelationEdge[] {
  const indexByName = new Map<string, number>();
  schema.tables.forEach((t, i) => {
    if (!indexByName.has(t.name)) indexByName.set(t.name, i);
  });

  return schema.tables.flatMap((table, ti) =>
    (table.foreignKeys ?? []).flatMap((fk, fkIndex) => {
      const target = indexByName.get(fk.references.table);
      const sourceCol = table.columns.findIndex(c => c.name === fk.column);
      const targetCol = target === undefined ? -1 : schema.tables[target].columns.findIndex(c => c.name === fk.references.column);
      if (target === undefined || sourceCol < 0 || targetCol < 0) return []; // incomplete foreign key
      const source = nodeId(ti);
      const targetId = nodeId(target);
      const sides = edgeSides(positions.get(source)?.x ?? 0, positions.get(targetId)?.x ?? 0);
      return [{
        id: `fk-${ti}-${fkIndex}`,
        source,
        sourceHandle: handleId(sourceCol, 'source', sides.source),
        target: targetId,
        targetHandle: handleId(targetCol, 'target', sides.target),
        type: 'relation' as const,
        animated: true,
        markerEnd: { type: MarkerType.ArrowClosed, color: EDGE_COLOR },
        style: { stroke: EDGE_COLOR },
        data: { relationType: fk.relationType ?? 'n:1', tableName: table.name, fkIndex },
      }];
    })
  );
}

interface GraphProps {
  schema: JSONSchema | null;
  schemaName?: string;
  /** Omit for a read-only diagram. */
  onSchemaChange?: (schema: JSONSchema) => void;
}

type PendingRelation = { from: { table: number; column: number }; to: { table: number; column: number } };

function Graph({ schema, schemaName, onSchemaChange }: GraphProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<TableNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<RelationEdge>([]);
  const [draggable, setDraggable] = useState(true);
  const [exportError, setExportError] = useState('');
  const [pending, setPending] = useState<PendingRelation | null>(null);
  const [pendingType, setPendingType] = useState<RelationType>('n:1');
  const [editing, setEditing] = useState<{ tableName: string; fkIndex: number } | null>(null);
  const { getNodes, fitView } = useReactFlow<TableNode, RelationEdge>();
  const containerRef = useRef<HTMLDivElement>(null);
  const prevTableCount = useRef(0);
  const editable = !!onSchemaChange;

  const onColorChange = useCallback(
    (tableName: string, color: string) => {
      if (schema && onSchemaChange) onSchemaChange(ops.setTableColor(schema, tableName, color));
    },
    [schema, onSchemaChange]
  );

  useEffect(() => {
    if (!schema) {
      setNodes([]);
      setEdges([]);
      prevTableCount.current = 0;
      return;
    }
    // Keep positions of tables already on the diagram (by name, then by slot
    // so a renamed table stays where it was).
    const previous = getNodes();
    const byName = new Map(previous.map(n => [n.data.table.name, n.position]));
    const layout = gridPositions(schema.tables);
    const nextNodes: TableNode[] = schema.tables.map((table, i) => ({
      id: nodeId(i),
      type: 'table',
      position: byName.get(table.name) ?? previous[i]?.position ?? layout[i],
      data: { table, fkColumns: (table.foreignKeys ?? []).map(fk => fk.column), editable, onColorChange },
    }));
    setNodes(nextNodes);
    setEdges(buildEdges(schema, new Map(nextNodes.map(n => [n.id, n.position]))));

    // Fit the view when a schema is loaded or tables are added/removed.
    if (prevTableCount.current !== schema.tables.length) {
      requestAnimationFrame(() => fitView({ padding: 0.15, duration: 200 }));
    }
    prevTableCount.current = schema.tables.length;
  }, [schema, editable, onColorChange, setNodes, setEdges, getNodes, fitView]);

  const refreshEdges = useCallback(() => {
    if (schema) setEdges(buildEdges(schema, new Map(getNodes().map(n => [n.id, n.position]))));
  }, [schema, getNodes, setEdges]);

  const resetLayout = useCallback(() => {
    if (!schema) return;
    const layout = gridPositions(schema.tables);
    const nextNodes = getNodes().map((n, i) => ({ ...n, position: layout[i] ?? n.position }));
    setNodes(nextNodes);
    setEdges(buildEdges(schema, new Map(nextNodes.map(n => [n.id, n.position]))));
    requestAnimationFrame(() => fitView({ padding: 0.15, duration: 200 }));
  }, [schema, getNodes, setNodes, setEdges, fitView]);

  const onConnect = useCallback((c: Connection) => {
    const from = { table: Number(c.source?.replace('table-', '')), column: columnFromHandle(c.sourceHandle) };
    const to = { table: Number(c.target?.replace('table-', '')), column: columnFromHandle(c.targetHandle) };
    if (from.column < 0 || to.column < 0 || Number.isNaN(from.table) || Number.isNaN(to.table)) return;
    if (from.table === to.table && from.column === to.column) return;
    setPendingType('n:1');
    setPending({ from, to });
  }, []);

  const confirmRelation = () => {
    if (!pending || !schema || !onSchemaChange) return;
    const source = schema.tables[pending.from.table];
    const target = schema.tables[pending.to.table];
    const fk: ForeignKey = {
      column: source.columns[pending.from.column].name,
      references: { table: target.name, column: target.columns[pending.to.column].name },
      relationType: pendingType,
    };
    onSchemaChange(ops.addForeignKey(schema, source.name, fk));
    setPending(null);
  };

  const exportImage = useCallback(async () => {
    const viewport = containerRef.current?.querySelector<HTMLElement>('.react-flow__viewport');
    const current = getNodes();
    if (!viewport || current.length === 0) return;

    setExportError('');
    const bounds = getNodesBounds(current);
    const padding = 40;
    const width = Math.ceil(bounds.width + padding * 2);
    const height = Math.ceil(bounds.height + padding * 2);
    const transform = getViewportForBounds(bounds, width, height, 1, 1, 0);
    try {
      const dataUrl = await toPng(viewport, {
        backgroundColor: '#ffffff',
        width,
        height,
        pixelRatio: 2,
        style: {
          width: `${width}px`,
          height: `${height}px`,
          transform: `translate(${transform.x + padding}px, ${transform.y + padding}px) scale(${transform.zoom})`,
        },
      });
      const link = document.createElement('a');
      link.download = `${fileStem(schemaName)}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error('Failed to export image', err);
      setExportError('Failed to export image');
    }
  }, [getNodes, schemaName]);

  const pendingLabel = useMemo(() => {
    if (!pending || !schema) return null;
    const s = schema.tables[pending.from.table];
    const t = schema.tables[pending.to.table];
    return {
      source: `${s?.name}.${s?.columns[pending.from.column]?.name}`,
      target: `${t?.name}.${t?.columns[pending.to.column]?.name}`,
    };
  }, [pending, schema]);

  const editingFk = editing && schema
    ? schema.tables.find(t => t.name === editing.tableName)?.foreignKeys?.[editing.fkIndex]
    : undefined;

  const updateEditing = (fk: ForeignKey) => {
    if (editing && schema && onSchemaChange) onSchemaChange(ops.updateForeignKey(schema, editing.tableName, editing.fkIndex, fk));
  };

  const hasTables = !!schema && schema.tables.length > 0;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b px-3 py-1.5">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={draggable} onCheckedChange={setDraggable} />
          Move tables
        </label>
        {editable && hasTables && (
          <span className="hidden text-xs text-muted-foreground lg:inline">
            Drag from a column dot to another column to add a relation · click a relation to edit it
          </span>
        )}
        {hasTables && (
          <div className="ml-auto flex items-center gap-2">
            {exportError && <span className="text-sm text-red-500">{exportError}</span>}
            <Button variant="outline" size="sm" onClick={resetLayout}>
              Reset layout
            </Button>
            <Button variant="outline" size="sm" onClick={exportImage}>
              PNG
            </Button>
          </div>
        )}
      </div>
      <div ref={containerRef} className="relative min-h-0 flex-1">
        {!hasTables && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-8 text-center text-muted-foreground">
            {editable ? 'Add a table in the panel on the left to start.' : 'This schema has no tables.'}
          </div>
        )}
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDragStop={refreshEdges}
          onConnect={editable ? onConnect : undefined}
          onEdgeClick={editable ? (_, edge) => edge.data && setEditing({ tableName: edge.data.tableName, fkIndex: edge.data.fkIndex }) : undefined}
          connectionMode={ConnectionMode.Loose}
          connectionLineStyle={{ stroke: EDGE_COLOR, strokeWidth: 2 }}
          nodesDraggable={draggable}
          nodesConnectable={editable}
          edgesFocusable={editable}
          deleteKeyCode={null}
          minZoom={0.1}
          fitView
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls showInteractive={false} />
          {nodes.length > 0 && <MiniMap pannable zoomable />}
        </ReactFlow>
      </div>

      <Dialog open={!!pending} onOpenChange={(open) => !open && setPending(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Create relation</DialogTitle>
            <DialogDescription>A foreign key is added to the first column.</DialogDescription>
          </DialogHeader>
          {pendingLabel && (
            <div className="flex items-center justify-between gap-2 rounded-md bg-muted p-2 font-mono text-xs">
              <span className="truncate">{pendingLabel.source}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                title="Swap direction"
                onClick={() => pending && setPending({ from: pending.to, to: pending.from })}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </Button>
              <span className="truncate">{pendingLabel.target}</span>
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Relation type</label>
            <Select value={pendingType} onValueChange={(v) => setPendingType(v as RelationType)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RELATION_TYPES.map(r => (
                  <SelectItem key={r.value} value={r.value}>
                    <span className="font-mono font-bold">{r.value}</span> <span className="text-muted-foreground">{r.label}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>Cancel</Button>
            <Button onClick={confirmRelation}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingFk} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Relation</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {editing?.tableName}.{editingFk?.column} → {editingFk?.references.table}.{editingFk?.references.column}
            </DialogDescription>
          </DialogHeader>
          {editingFk && (
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1.5">
                <label className="text-sm font-medium">Relation type</label>
                <Select
                  value={editingFk.relationType ?? 'n:1'}
                  onValueChange={(v) => updateEditing({ ...editingFk, relationType: v as RelationType })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RELATION_TYPES.map(r => (
                      <SelectItem key={r.value} value={r.value}>
                        <span className="font-mono font-bold">{r.value}</span> <span className="text-muted-foreground">{r.label}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {(['onDelete', 'onUpdate'] as const).map(key => (
                <div key={key} className="space-y-1.5">
                  <label className="text-sm font-medium">{key === 'onDelete' ? 'On delete' : 'On update'}</label>
                  <Select
                    value={editingFk[key] ?? 'default'}
                    onValueChange={(v) => updateEditing({ ...editingFk, [key]: v === 'default' ? undefined : (v as ReferentialAction) })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">Default</SelectItem>
                      {REFERENTIAL_ACTIONS.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button
              variant="destructive"
              onClick={() => {
                if (editing && schema && onSchemaChange) onSchemaChange(ops.removeForeignKey(schema, editing.tableName, editing.fkIndex));
                setEditing(null);
              }}
            >
              Delete relation
            </Button>
            <Button onClick={() => setEditing(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SchemaGraph(props: GraphProps) {
  return (
    <ReactFlowProvider>
      <Graph {...props} />
    </ReactFlowProvider>
  );
}
