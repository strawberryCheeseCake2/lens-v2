import { useEffect, useState, useCallback, useRef } from 'react';
import { ReactFlow, Background, Controls, MarkerType, applyNodeChanges, applyEdgeChanges, useReactFlow } from '@xyflow/react';
import { nodeTypes } from './Nodes.jsx';
import { autoLayout } from '../structure.js';

// Edge ids encode their meaning: "t|behavior|entity" (behavior targets entity),
// "m|member|collection" (entity is a member of collection).
function buildEdges(plan) {
  const edges = [];
  for (const b of plan.behaviors)
    for (const t of b.targets)
      edges.push({
        id: `t|${b.id}|${t}`,
        source: b.id,
        target: t,
        targetHandle: 'behavior',
        className: 'edge-target',
        markerEnd: { type: MarkerType.ArrowClosed },
      });
  for (const e of plan.entities)
    for (const m of e.members)
      edges.push({
        id: `m|${m}|${e.id}`,
        source: m,
        target: e.id,
        targetHandle: 'member',
        className: 'edge-member',
        markerEnd: { type: MarkerType.Arrow },
      });
  return edges;
}

// Proposed nodes sit beside their links, following the same directions as the real graph.
function ghostNodes(ghost, real, highlight) {
  if (!ghost?.nodes?.length) return [];
  const pos = new Map(real.map((n) => [n.id, n.position]));
  const maxX = real.length ? Math.max(...real.map((n) => n.position.x)) : 0;
  const minY = real.length ? Math.min(...real.map((n) => n.position.y)) : 0;
  const taken = [];
  const free = (p) => {
    let q = { ...p };
    while (taken.some((t) => Math.abs(t.x - q.x) < 200 && Math.abs(t.y - q.y) < 190)) q = { ...q, y: q.y + 200 };
    taken.push(q);
    return q;
  };
  for (const p of pos.values()) taken.push(p);
  return ghost.nodes.map((g) => {
    const linked = ghost.links.flatMap((link) => {
      const outgoing = link.from === g.id;
      if (!outgoing && link.to !== g.id) return [];
      const other = pos.get(outgoing ? link.to : link.from);
      if (!other) return [];
      return [{ x: other.x + (outgoing ? 240 : -240), y: other.y }];
    });
    const anchor = linked.length
      ? { x: g.type === 'behavior' ? Math.max(...linked.map((p) => p.x)) : linked.reduce((a, p) => a + p.x, 0) / linked.length, y: linked.reduce((a, p) => a + p.y, 0) / linked.length }
      : { x: maxX + 260, y: minY };
    return {
      id: g.id,
      type: 'ghost',
      position: free(anchor),
      draggable: false,
      selectable: false,
      deletable: false,
      connectable: false,
      data: { item: g, lens: highlight?.has(g.id) ? 'on' : null },
    };
  });
}

function ghostEdges(ghost) {
  return (ghost?.links || []).map((l) => ({
    id: `ghost|${l.kind}|${l.from}|${l.to}`,
    source: l.from,
    target: l.to,
    targetHandle: l.kind === 'target' ? 'behavior' : 'member',
    className: 'edge-ghost',
    selectable: false,
    deletable: false,
    markerEnd: { type: l.kind === 'target' ? MarkerType.ArrowClosed : MarkerType.Arrow },
  }));
}

// `graph` is the canvas resolved with palette content; node positions live in `positionsRef`.
export default function GraphView({ graph: plan, badges, warnings, highlight, ghost, fitKey, flashKey, busyIds, layoutVersion, positionsRef, onSelect, onConnectLink, onDeleteLinks, onDeleteNodes, onDropMaterial }) {
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const { fitView, screenToFlowPosition } = useReactFlow();

  // Rebuild nodes from the plan, keeping position, size and selection of nodes that already exist.
  useEffect(() => {
    setNodes((prev) => {
      const old = new Map(prev.map((n) => [n.id, n]));
      const layout = autoLayout(plan);
      const make = (item, type) => {
        const o = old.get(item.id);
        return {
          ...(o || {}),
          id: item.id,
          type,
          position: o?.position || positionsRef.current[item.id] || layout[item.id] || { x: 0, y: 0 },
          data: { item, busy: busyIds.has(item.id), alts: badges[item.id]?.alts || 0, warn: warnings?.get(item.id) || null, flashKey, lens: highlight ? (highlight.has(item.id) ? 'on' : 'dim') : null },
        };
      };
      const real = [...plan.behaviors.map((b) => make(b, 'behavior')), ...plan.entities.map((e) => make(e, 'entity'))];
      return [...real, ...ghostNodes(ghost, real, highlight)];
    });
  }, [plan, busyIds, badges, warnings, flashKey, highlight, ghost]);

  useEffect(() => {
    const t = setTimeout(() => fitView({ padding: 0.15 }), 150);
    return () => clearTimeout(t);
  }, []);

  // The panel beside the graph changed width (lens opened or closed): fit again.
  const mountedFit = useRef(fitKey);
  useEffect(() => {
    if (fitKey === mountedFit.current) return;
    mountedFit.current = fitKey;
    const t = setTimeout(() => fitView({ padding: 0.15, duration: 250 }), 80);
    return () => clearTimeout(t);
  }, [fitKey]);

  // "Tidy layout": lay the graph out from scratch (not on mount; new nodes get a layout position already).
  const mountedLayout = useRef(layoutVersion);
  useEffect(() => {
    if (layoutVersion === mountedLayout.current) return;
    mountedLayout.current = layoutVersion;
    const layout = autoLayout(plan);
    setNodes((prev) => {
      const real = prev.filter((n) => n.type !== 'ghost').map((n) => ({ ...n, position: layout[n.id] || n.position }));
      return [...real, ...ghostNodes(ghost, real, highlight)];
    });
    const t = setTimeout(() => fitView({ padding: 0.15, duration: 300 }), 120);
    return () => clearTimeout(t);
  }, [layoutVersion]);

  useEffect(() => {
    setEdges((prev) => {
      const sel = new Set(prev.filter((e) => e.selected).map((e) => e.id));
      return [...buildEdges(plan).map((e) => ({ ...e, selected: sel.has(e.id) })), ...ghostEdges(ghost)];
    });
  }, [plan, ghost]);

  useEffect(() => {
    for (const n of nodes) if (n.type !== 'ghost') positionsRef.current[n.id] = n.position;
  }, [nodes]);

  const onDragOver = useCallback((e) => {
    if (!e.dataTransfer.types.includes('application/lensv3-material')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);
  const onDrop = useCallback(
    (e) => {
      const id = e.dataTransfer.getData('application/lensv3-material');
      if (!id) return;
      e.preventDefault();
      onDropMaterial(id, screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    },
    [onDropMaterial, screenToFlowPosition]
  );

  const onNodesChange = useCallback((changes) => setNodes((nds) => applyNodeChanges(changes.filter((c) => c.type !== 'remove'), nds)), []);
  const onEdgesChange = useCallback((changes) => setEdges((eds) => applyEdgeChanges(changes.filter((c) => c.type !== 'remove'), eds)), []);

  const isValidConnection = useCallback(
    (c) => {
      if (c.source === c.target) return false;
      return plan.entities.some((e) => e.id === c.target);
    },
    [plan]
  );

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnectLink}
      isValidConnection={isValidConnection}
      onSelectionChange={({ nodes: sel }) => onSelect(sel.length === 1 ? sel[0].id : null)}
      onNodesDelete={(ns) => onDeleteNodes(ns.map((n) => n.id))}
      onEdgesDelete={(es) => onDeleteLinks(es.map((e) => e.id))}
      onDragOver={onDragOver}
      onDrop={onDrop}
      deleteKeyCode={['Backspace', 'Delete']}
      minZoom={0.1}
    >
      <Background gap={24} size={1} />
      <Controls />
    </ReactFlow>
  );
}
