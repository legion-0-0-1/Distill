import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  getNodesBounds,
  getViewportForBounds,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { toPng, toSvg } from 'html-to-image';
import { BookOpenText, ChevronRight, Expand, Shrink, Star } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defaultCollapsed, layoutMindTree, type MindNode, type PlacedNode } from '../../engine/graph/view';
import { RELATION_LABELS, type RelationType } from '../../engine/types';
import { registerMapExporter } from '../../export/image';
import { useMindTree, useProjectView } from '../hooks';
import { useStore } from '../store';
import { cx, IconButton, topicColor, Tooltip } from '../components/ui';

type NodeData = {
  placed: PlacedNode;
  selected: boolean;
  dim: boolean;
  collapsed: boolean;
  showDef: boolean;
  starred: boolean;
  onToggle: (id: string) => void;
};
type MapNode = Node<NodeData, 'root' | 'topic' | 'concept'>;
type TreeEdgeData = { color: string; via?: string; dim: boolean };
type CrossEdgeData = { type: RelationType; dim: boolean; emphasis: boolean };

const handleCls = '!h-1 !w-1 !min-h-0 !min-w-0 !border-0 !bg-transparent';
function Handles() {
  return (
    <>
      <Handle id="l-t" type="target" position={Position.Left} className={handleCls} isConnectable={false} />
      <Handle id="l-s" type="source" position={Position.Left} className={handleCls} isConnectable={false} />
      <Handle id="r-t" type="target" position={Position.Right} className={handleCls} isConnectable={false} />
      <Handle id="r-s" type="source" position={Position.Right} className={handleCls} isConnectable={false} />
    </>
  );
}

function Toggle({ data }: { data: NodeData }) {
  const { placed } = data;
  if (!placed.node.children.length) return null;
  const side = placed.side === -1 ? 'left' : 'right';
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        data.onToggle(placed.node.id);
      }}
      aria-label={data.collapsed ? `Show ${placed.hiddenChildren} more` : 'Collapse'}
      className={cx(
        'nodrag absolute top-1/2 z-10 flex h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded-full border border-rule-strong bg-sheet px-1 text-[10px] font-semibold text-graphite shadow-sm hover:border-ink hover:text-ink',
        side === 'right' ? '-right-2.5 translate-x-1/2' : '-left-2.5 -translate-x-1/2',
      )}
    >
      {data.collapsed ? `+${placed.hiddenChildren}` : <ChevronRight className={cx('h-3 w-3', side === 'left' ? 'rotate-180' : '')} />}
    </button>
  );
}

const RootNode = memo(function RootNode({ data }: NodeProps<MapNode>) {
  const project = useStore((s) => s.project);
  return (
    <div
      className="flex h-full w-full flex-col justify-center rounded-xl bg-ink px-5 text-sheet shadow-lift"
      style={{ width: data.placed.width, height: data.placed.height }}
    >
      <Handles />
      <p className="truncate text-[17px] font-semibold leading-tight">{data.placed.node.label}</p>
      <p className="mt-0.5 text-xs text-sheet/70">
        {project?.concepts.length ?? 0} concepts from {project?.docs.length ?? 0} {project?.docs.length === 1 ? 'source' : 'sources'}
      </p>
      <Toggle data={data} />
    </div>
  );
});

const TopicNode = memo(function TopicNode({ data }: NodeProps<MapNode>) {
  const { placed, selected, dim, showDef } = data;
  const n = placed.node;
  return (
    <div
      className={cx(
        'relative flex h-full flex-col overflow-hidden rounded-lg border bg-sheet pl-4 pr-4 transition-opacity',
        selected ? 'border-ink shadow-pop' : 'border-rule shadow-lift',
        dim && 'opacity-30',
      )}
      style={{ width: placed.width, height: placed.height }}
    >
      <Handles />
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: topicColor(n.color) }} />
      <div className="flex min-h-0 flex-1 flex-col justify-center py-2.5">
        <p className="flex items-center gap-1.5 truncate text-[16px] font-bold leading-tight text-ink">
          <span className={cx(selected && 'marker')}>{n.label}</span>
          {data.starred && <Star className="h-3.5 w-3.5 shrink-0 text-graphite" fill="currentColor" />}
        </p>
        {showDef && n.definition && <p className="book mt-1 line-clamp-3 text-[12.5px] leading-[1.45] text-ink-soft">{n.definition}</p>}
      </div>
      <Toggle data={data} />
    </div>
  );
});

const ConceptNode = memo(function ConceptNode({ data }: NodeProps<MapNode>) {
  const { placed, selected, dim, showDef } = data;
  const n = placed.node;
  return (
    <div
      className={cx(
        'relative flex h-full flex-col rounded-lg border bg-sheet px-3 transition-opacity',
        selected ? 'border-ink shadow-pop' : 'border-rule hover:border-rule-strong',
        dim && 'opacity-30',
      )}
      style={{ width: placed.width, height: placed.height }}
    >
      <Handles />
      <div className="flex min-h-0 flex-1 flex-col justify-center py-2">
        <p className="flex items-center gap-1.5 text-[13.5px] font-semibold leading-tight text-ink">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: topicColor(n.color) }} />
          <span className={cx('truncate', selected && 'marker')}>{n.label}</span>
          {data.starred && <Star className="h-3 w-3 shrink-0 text-graphite" fill="currentColor" />}
        </p>
        {showDef && n.definition && <p className="book mt-1 line-clamp-3 text-[12px] leading-[1.42] text-graphite">{n.definition}</p>}
      </div>
      <Toggle data={data} />
    </div>
  );
});

const VIA_SHORT: Partial<Record<RelationType, string>> = { is_a: 'type of', part_of: 'part of', causes: 'leads to', needs: 'needs', contrasts: 'unlike' };

function TreeEdge(props: EdgeProps<Edge<TreeEdgeData>>) {
  const [path, lx, ly] = getBezierPath({ ...props, curvature: 0.35 });
  const d = props.data!;
  return (
    <>
      <BaseEdge path={path} style={{ stroke: d.color, strokeWidth: 1.6, opacity: d.dim ? 0.15 : 0.55 }} />
      {d.via && !d.dim && (
        <EdgeLabelRenderer>
          <div
            className="pointer-events-none absolute rounded bg-paper px-1 text-[10px] leading-4 text-graphite"
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
          >
            {d.via}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

function CrossEdge(props: EdgeProps<Edge<CrossEdgeData>>) {
  const [path, lx, ly] = getBezierPath({ ...props, curvature: 0.5 });
  const d = props.data!;
  const color = `var(--rel-${d.type})`;
  return (
    <>
      <BaseEdge
        path={path}
        style={{ stroke: color, strokeWidth: d.emphasis ? 2 : 1.3, strokeDasharray: d.type === 'related' ? '2 4' : '6 5', opacity: d.dim ? 0.08 : d.emphasis ? 0.95 : 0.6 }}
      />
      {d.emphasis && (
        <EdgeLabelRenderer>
          <div
            className="pointer-events-none absolute rounded-full border bg-sheet px-1.5 text-[10px] font-medium leading-4"
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, color, borderColor: color }}
          >
            {RELATION_LABELS[d.type].verb}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { root: RootNode, topic: TopicNode, concept: ConceptNode };
const edgeTypes = { tree: TreeEdge, cross: CrossEdge };

export function MapView() {
  return (
    <ReactFlowProvider>
      <MapCanvas />
    </ReactFlowProvider>
  );
}

function MapCanvas() {
  const tree = useMindTree();
  const view = useProjectView();
  const { selected, select, showDefinitions, setShowDefinitions, crossLinks, setCrossLinks, hiddenRelationTypes, toggleRelationType, theme } = useStore();
  const projectId = useStore((s) => s.project?.id);
  const rf = useReactFlow();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const initFor = useRef<string | null>(null);

  // Collapse big maps on first open of each project.
  useEffect(() => {
    if (tree && projectId && initFor.current !== projectId) {
      initFor.current = projectId;
      setCollapsed(defaultCollapsed(tree));
      // Fit the whole map, but never open so far out that the text is unreadable:
      // large maps open centred on the subject at a reading zoom instead.
      requestAnimationFrame(() =>
        requestAnimationFrame(async () => {
          await rf.fitView({ padding: 0.12, duration: 0 });
          if (rf.getZoom() < 0.55) {
            const root = rf.getNodes().find((n) => n.type === 'root');
            if (root) rf.setCenter(root.position.x + (root.width ?? 240) / 2, root.position.y + (root.height ?? 64) / 2, { zoom: 0.62, duration: 0 });
          }
        }),
      );
    }
  }, [tree, projectId, rf]);

  const onToggle = useCallback((id: string) => {
    setCollapsed((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const placed = useMemo(() => (tree ? layoutMindTree(tree, collapsed, showDefinitions) : []), [tree, collapsed, showDefinitions]);
  const placedById = useMemo(() => new Map(placed.map((p) => [p.node.id, p])), [placed]);

  // Reveal a selected concept that sits inside a collapsed branch.
  useEffect(() => {
    if (!selected || !tree) return;
    const nodeId = tree.nodeOfConcept.get(selected);
    if (!nodeId) return;
    if (placedById.has(nodeId)) {
      const p = placedById.get(nodeId)!;
      const z = Math.max(rf.getZoom(), 0.85);
      rf.setCenter(p.x + p.width / 2, p.y + p.height / 2, { zoom: z, duration: 450 });
      return;
    }
    const path: string[] = [];
    const find = (n: MindNode): boolean => {
      if (n.id === nodeId) return true;
      for (const c of n.children) if (find(c)) return path.push(n.id), true;
      return false;
    };
    find(tree.root);
    setCollapsed((cur) => {
      const next = new Set(cur);
      path.forEach((id) => next.delete(id));
      return next;
    });
  }, [selected, tree, placedById, rf]);

  const neighbors = useMemo(() => {
    if (!selected || !view) return null;
    const s = new Set<string>([selected]);
    for (const r of view.byConcept.get(selected) ?? []) {
      if (hiddenRelationTypes.includes(r.type) && r.type === 'related') continue;
      s.add(r.from);
      s.add(r.to);
    }
    return s;
  }, [selected, view, hiddenRelationTypes]);

  const starred = useMemo(() => new Set(view?.concepts.filter((c) => c.starred).map((c) => c.id)), [view]);

  const nodes: MapNode[] = useMemo(
    () =>
      placed.map((p) => {
        const cid = p.node.conceptId;
        return {
          id: p.node.id,
          type: p.node.kind,
          position: { x: p.x, y: p.y },
          width: p.width,
          height: p.height,
          draggable: false,
          selectable: false,
          data: {
            placed: p,
            selected: !!cid && cid === selected,
            dim: !!neighbors && p.node.kind !== 'root' && !(cid && neighbors.has(cid)),
            collapsed: collapsed.has(p.node.id),
            showDef: showDefinitions,
            starred: !!cid && starred.has(cid),
            onToggle,
          },
        };
      }),
    [placed, selected, neighbors, collapsed, showDefinitions, starred, onToggle],
  );

  const edges: Edge[] = useMemo(() => {
    if (!tree) return [];
    const out: Edge[] = [];
    for (const p of placed) {
      if (!p.parentId) continue;
      const right = p.side !== -1;
      const n = p.node;
      const dim = !!neighbors && !(n.conceptId && neighbors.has(n.conceptId));
      out.push({
        id: `t-${p.parentId}-${n.id}`,
        source: p.parentId,
        target: n.id,
        sourceHandle: right ? 'r-s' : 'l-s',
        targetHandle: right ? 'l-t' : 'r-t',
        type: 'tree',
        data: { color: n.kind === 'topic' ? 'var(--rule-strong)' : topicColor(n.color), via: n.via && n.via !== 'topic' ? VIA_SHORT[n.via as RelationType] : undefined, dim },
      });
    }
    if (crossLinks !== 'none') {
      for (const l of tree.crossLinks) {
        if (hiddenRelationTypes.includes(l.type)) continue;
        const touches = selected && (l.from === selected || l.to === selected);
        if (crossLinks === 'selected' && !touches) continue;
        const a = placedById.get(tree.nodeOfConcept.get(l.from)!);
        const b = placedById.get(tree.nodeOfConcept.get(l.to)!);
        if (!a || !b) continue;
        const forward = b.x + b.width / 2 >= a.x + a.width / 2;
        out.push({
          id: `x-${l.id}`,
          source: a.node.id,
          target: b.node.id,
          sourceHandle: forward ? 'r-s' : 'l-s',
          targetHandle: forward ? 'l-t' : 'r-t',
          type: 'cross',
          data: { type: l.type, dim: !!selected && !touches, emphasis: !!touches },
        });
      }
    }
    return out;
  }, [tree, placed, placedById, crossLinks, hiddenRelationTypes, selected, neighbors]);

  // Image export of the whole map.
  useEffect(() => {
    return registerMapExporter(async (format) => {
      const el = document.querySelector<HTMLElement>('.distill-map .react-flow__viewport');
      if (!el) throw new Error('Open the map to export it.');
      const bounds = getNodesBounds(nodes);
      const pad = 60;
      const width = Math.min(8000, bounds.width + pad * 2);
      const height = Math.min(8000, bounds.height + pad * 2);
      const vp = getViewportForBounds(bounds, width, height, 0.05, 2, pad);
      const opts = {
        backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() || '#eef1f4',
        width,
        height,
        pixelRatio: format === 'png' ? 2 : 1,
        style: { width: `${width}px`, height: `${height}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
      };
      return format === 'png' ? toPng(el, opts) : toSvg(el, opts);
    });
  }, [nodes]);

  if (!tree) return null;
  const relTypes: RelationType[] = ['is_a', 'part_of', 'causes', 'needs', 'contrasts', 'uses', 'related'];

  return (
    <div className="distill-map relative h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={(_, n) => {
          const cid = (n.data as NodeData).placed.node.conceptId;
          if (cid) select(cid === selected ? null : cid);
        }}
        onNodeDoubleClick={(_, n) => onToggle(n.id)}
        onPaneClick={() => select(null)}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable={false}
        minZoom={0.08}
        maxZoom={2.2}
        fitView
        fitViewOptions={{ padding: 0.12 }}
        forceColorMode={theme}
        onlyRenderVisibleElements
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="var(--rule-strong)" />
        <Controls showInteractive={false} position="bottom-left" className="distill-controls" />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(n) => {
            const p = (n.data as NodeData).placed;
            return p.node.kind === 'root' ? 'var(--ink)' : topicColor(p.node.color);
          }}
          nodeStrokeWidth={0}
          maskColor="color-mix(in srgb, var(--paper) 70%, transparent)"
          className="!hidden !rounded-lg !border !border-rule !bg-sheet md:!block"
        />
      </ReactFlow>

      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start gap-2">
        <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-rule bg-sheet p-1 shadow-lift">
          <IconButton label={showDefinitions ? 'Hide definitions' : 'Show definitions'} active={showDefinitions} onClick={() => setShowDefinitions(!showDefinitions)}>
            <BookOpenText className="h-4 w-4" />
          </IconButton>
          <IconButton label="Expand everything" onClick={() => setCollapsed(new Set())}>
            <Expand className="h-4 w-4" />
          </IconButton>
          <IconButton label="Collapse to topics" onClick={() => setCollapsed(new Set(tree.root.children.map((t) => t.id)))}>
            <Shrink className="h-4 w-4" />
          </IconButton>
        </div>

        <div className="pointer-events-auto flex items-center rounded-lg border border-rule bg-sheet p-1 text-[13px] shadow-lift" role="group" aria-label="Connections to show">
          <span className="px-2 text-graphite">Links</span>
          {(['selected', 'all', 'none'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setCrossLinks(m)}
              aria-pressed={crossLinks === m}
              className={cx('h-7 rounded-md px-2.5', crossLinks === m ? 'bg-ink text-sheet' : 'text-graphite hover:text-ink')}
            >
              {m === 'selected' ? 'Selected' : m === 'all' ? 'All' : 'None'}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto hidden flex-wrap items-center gap-1 rounded-lg border border-rule bg-sheet px-2 py-1 shadow-lift md:flex" role="group" aria-label="Link types">
          {relTypes.map((t) => {
            const on = !hiddenRelationTypes.includes(t);
            return (
              <Tooltip key={t} label={on ? `Hide “${RELATION_LABELS[t].label.toLowerCase()}” links` : `Show “${RELATION_LABELS[t].label.toLowerCase()}” links`}>
                <button
                  onClick={() => toggleRelationType(t)}
                  aria-pressed={on}
                  className={cx('flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px]', on ? 'text-ink' : 'text-pencil line-through')}
                >
                  <svg width="16" height="4" aria-hidden>
                    <line x1="0" y1="2" x2="16" y2="2" stroke={`var(--rel-${t})`} strokeWidth="2" strokeDasharray={t === 'related' ? '2 3' : '5 3'} />
                  </svg>
                  {RELATION_LABELS[t].label}
                </button>
              </Tooltip>
            );
          })}
        </div>
      </div>
      {!selected && (
        <p className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 rounded-full md:block border border-rule bg-sheet/90 px-3 py-1 text-xs text-graphite shadow-lift">
          Click a concept to see its definition and connections. Double-click to fold a branch.
        </p>
      )}
    </div>
  );
}
