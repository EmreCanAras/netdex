import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Crosshair, ExternalLink, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { NetworkGraphDto, NetworkLinkDto, NetworkNodeDto } from '../types/wiki';
import { getLifeStatusMeta, getRelationshipStyle, humanizeEnum } from '../utils/taxonomyAndTime';
import { WikiLink } from './WikiLink';

interface SimNode extends NetworkNodeDto {
  x: number;
  y: number;
  vx: number;
  vy: number;
  pinned?: boolean;
}

export const EcologicalNetworkGraph: React.FC<{
  graph: NetworkGraphDto;
  hops?: number;
  onHopsChange?: (hops: number) => void;
  onRecenterSpecies?: (speciesId: number) => void;
  height?: number;
}> = ({ graph, hops, onHopsChange, onRecenterSpecies, height = 460 }) => {
  const [relFilter, setRelFilter] = useState<string>('ALL');
  const [evFilter, setEvFilter] = useState<string>('ALL');
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(graph.focusSpeciesId);
  const [selectedLink, setSelectedLink] = useState<NetworkLinkDto | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<number | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [, setTick] = useState(0);

  const simNodesRef = useRef<SimNode[]>([]);
  const draggingNodeRef = useRef<SimNode | null>(null);
  const panningRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const width = 760;

  // Distinct relationship types & evidence statuses present in the loaded graph
  const availableRelTypes = useMemo(
    () => Array.from(new Set(graph.links.map((l) => l.relationshipType))).sort(),
    [graph.links]
  );
  const availableEvStatuses = useMemo(
    () => Array.from(new Set(graph.links.map((l) => l.evidenceStatus))).sort(),
    [graph.links]
  );

  // Filtered edges & active nodes
  const filteredLinks = useMemo(() => {
    return graph.links.filter((l) => {
      if (relFilter !== 'ALL' && l.relationshipType !== relFilter) return false;
      if (evFilter !== 'ALL' && l.evidenceStatus !== evFilter) return false;
      return true;
    });
  }, [graph.links, relFilter, evFilter]);

  const activeNodeIds = useMemo(() => {
    const ids = new Set<number>();
    if (graph.focusSpeciesId != null) ids.add(graph.focusSpeciesId);
    for (const l of filteredLinks) {
      ids.add(l.sourceSpeciesId);
      ids.add(l.targetSpeciesId);
    }
    return ids;
  }, [filteredLinks, graph.focusSpeciesId]);

  const activeNodes = useMemo(
    () => graph.nodes.filter((n) => activeNodeIds.has(n.speciesId)),
    [graph.nodes, activeNodeIds]
  );

  // Initialize & run clean deterministic force-directed layout when nodes/links change
  useEffect(() => {
    setSelectedNodeId(graph.focusSpeciesId);
    setSelectedLink(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });

    const cx = width / 2;
    const cy = height / 2;
    const count = Math.max(activeNodes.length, 1);

    const simNodes: SimNode[] = activeNodes.map((n, idx) => {
      if (n.speciesId === graph.focusSpeciesId) {
        return { ...n, x: cx, y: cy, vx: 0, vy: 0, pinned: true };
      }
      const radius = n.hopDistance === 2 ? Math.min(width, height) * 0.39 : Math.min(width, height) * 0.25;
      const angle = (2 * Math.PI * idx) / count;
      return {
        ...n,
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
        vx: 0,
        vy: 0,
      };
    });

    simNodesRef.current = simNodes;
    const nodeMap = new Map<number, SimNode>(simNodes.map((sn) => [sn.speciesId, sn]));

    let frameId = 0;
    let step = 0;
    const maxSteps = 150;

    const stepSimulation = () => {
      const alpha = Math.max(0.03, 1 - step / maxSteps);

      // 1. Repulsion (Coulomb)
      for (let i = 0; i < simNodes.length; i++) {
        for (let j = i + 1; j < simNodes.length; j++) {
          const a = simNodes[i];
          const b = simNodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let distSq = dx * dx + dy * dy;
          if (distSq < 4) {
            dx = (i % 2 === 0 ? 1 : -1) * 2;
            dy = (j % 2 === 0 ? 1 : -1) * 2;
            distSq = 8;
          }
          const force = (2600 * alpha) / distSq;
          const dist = Math.sqrt(distSq);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          if (!a.pinned) {
            a.vx -= fx;
            a.vy -= fy;
          }
          if (!b.pinned) {
            b.vx += fx;
            b.vy += fy;
          }
        }
      }

      // 2. Spring attraction along interaction edges
      for (const link of filteredLinks) {
        const src = nodeMap.get(link.sourceSpeciesId);
        const tgt = nodeMap.get(link.targetSpeciesId);
        if (!src || !tgt) continue;
        const dx = tgt.x - src.x;
        const dy = tgt.y - src.y;
        const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const targetLen = src.hopDistance === 0 || tgt.hopDistance === 0 ? 130 : 105;
        const spring = (dist - targetLen) * 0.045 * alpha;
        const fx = (dx / dist) * spring;
        const fy = (dy / dist) * spring;
        if (!src.pinned) {
          src.vx += fx;
          src.vy += fy;
        }
        if (!tgt.pinned) {
          tgt.vx -= fx;
          tgt.vy -= fy;
        }
      }

      // 3. Gentle centering gravity & velocity integration
      for (const n of simNodes) {
        if (n.pinned) continue;
        n.vx += (cx - n.x) * 0.008 * alpha;
        n.vy += (cy - n.y) * 0.008 * alpha;
        n.vx *= 0.78;
        n.vy *= 0.78;
        n.x = Math.max(46, Math.min(width - 46, n.x + n.vx));
        n.y = Math.max(36, Math.min(height - 36, n.y + n.vy));
      }

      step++;
      setTick((t) => t + 1);
      if (step < maxSteps) {
        frameId = window.requestAnimationFrame(stepSimulation);
      }
    };

    // Run 50 synchronous warm-up steps so initial paint is already neatly untangled!
    for (let warm = 0; warm < 55; warm++) {
      stepSimulation();
    }
    frameId = window.requestAnimationFrame(stepSimulation);

    return () => window.cancelAnimationFrame(frameId);
  }, [activeNodes, filteredLinks, graph.focusSpeciesId, height]);

  const nodeById = useMemo(() => {
    const map = new Map<number, SimNode>();
    for (const sn of simNodesRef.current) {
      map.set(sn.speciesId, sn);
    }
    return map;
  }, [simNodesRef.current, activeNodes, filteredLinks, pan, zoom, hoveredNodeId, selectedNodeId]);

  const spotlightNodeId = hoveredNodeId ?? selectedNodeId;
  const connectedIds = useMemo(() => {
    if (spotlightNodeId == null) return null;
    const s = new Set<number>([spotlightNodeId]);
    for (const l of filteredLinks) {
      if (l.sourceSpeciesId === spotlightNodeId) s.add(l.targetSpeciesId);
      if (l.targetSpeciesId === spotlightNodeId) s.add(l.sourceSpeciesId);
    }
    return s;
  }, [spotlightNodeId, filteredLinks]);

  const selectedNode = selectedNodeId != null ? graph.nodes.find((n) => n.speciesId === selectedNodeId) || null : null;

  // Pointer drag handlers
  const svgPoint = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const scaleX = width / rect.width;
    const scaleY = height / rect.height;
    return {
      x: ((clientX - rect.left) * scaleX - pan.x) / zoom,
      y: ((clientY - rect.top) * scaleY - pan.y) / zoom,
    };
  };

  return (
    <div className="lab-panel">
      {/* Top Interactive Filter & Depth Toolbar */}
      <div className="lab-toolbar">
        <div className="lab-filter-group">
          {hops !== undefined && onHopsChange && (
            <>
              <strong style={{ marginRight: 2 }}>Trophic depth:</strong>
              <button
                type="button"
                className={`filter-chip ${hops === 1 ? 'active' : ''}`}
                onClick={() => onHopsChange(1)}
              >
                1-Hop Direct Guild
              </button>
              <button
                type="button"
                className={`filter-chip ${hops === 2 ? 'active' : ''}`}
                onClick={() => onHopsChange(2)}
              >
                2-Hop Trophic Cascade
              </button>
              <span style={{ color: '#a2a9b1', margin: '0 4px' }}>|</span>
            </>
          )}

          <strong>Relation:</strong>
          <button
            type="button"
            className={`filter-chip ${relFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setRelFilter('ALL')}
          >
            All ({graph.links.length})
          </button>
          {availableRelTypes.map((rt) => {
            const st = getRelationshipStyle(rt);
            return (
              <button
                key={rt}
                type="button"
                className={`filter-chip ${relFilter === rt ? 'active' : ''}`}
                style={relFilter === rt ? { background: st.color, borderColor: st.color } : undefined}
                onClick={() => setRelFilter(rt)}
              >
                {humanizeEnum(rt)}
              </button>
            );
          })}
        </div>

        <div className="lab-filter-group">
          {availableEvStatuses.length > 1 && (
            <select
              className="wiki-select"
              style={{ width: 'auto', padding: '3px 8px', fontSize: '0.78rem' }}
              value={evFilter}
              onChange={(e) => setEvFilter(e.target.value)}
              aria-label="Filter by evidence status"
            >
              <option value="ALL">All evidence types</option>
              {availableEvStatuses.map((ev) => (
                <option key={ev} value={ev}>
                  {humanizeEnum(ev)}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="wiki-btn wiki-btn-sm"
            onClick={() => setZoom((z) => Math.min(2.2, z + 0.2))}
            title="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="wiki-btn wiki-btn-sm"
            onClick={() => setZoom((z) => Math.max(0.55, z - 0.2))}
            title="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <button
            type="button"
            className="wiki-btn wiki-btn-sm"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Reset view"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* Main Split: Interactive Force-Directed SVG Canvas + Relational Inspector */}
      <div className="network-split">
        <div style={{ position: 'relative', background: '#f8fafd', userSelect: 'none' }}>
          {filteredLinks.length === 0 && activeNodes.length <= 1 ? (
            <div style={{ padding: 48, textAlign: 'center', color: '#54595d' }}>
              No ecological interactions match the active filter criteria for this scope.
            </div>
          ) : (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              style={{ width: '100%', height, display: 'block', cursor: panningRef.current ? 'grabbing' : 'grab' }}
              onMouseDown={(e) => {
                if (e.target === svgRef.current) {
                  panningRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pan.x,
                    origY: pan.y,
                  };
                }
              }}
              onMouseMove={(e) => {
                if (draggingNodeRef.current) {
                  const pt = svgPoint(e.clientX, e.clientY);
                  draggingNodeRef.current.x = pt.x;
                  draggingNodeRef.current.y = pt.y;
                  draggingNodeRef.current.pinned = true;
                  setTick((t) => t + 1);
                } else if (panningRef.current) {
                  const dx = e.clientX - panningRef.current.startX;
                  const dy = e.clientY - panningRef.current.startY;
                  setPan({ x: panningRef.current.origX + dx, y: panningRef.current.origY + dy });
                }
              }}
              onMouseUp={() => {
                draggingNodeRef.current = null;
                panningRef.current = null;
              }}
              onMouseLeave={() => {
                draggingNodeRef.current = null;
                panningRef.current = null;
              }}
            >
              <defs>
                {['PREDATION', 'SCAVENGING', 'PARASITISM', 'COMPETITION', 'MUTUALISM', 'COMMENSALISM', 'HERBIVORY', 'AMENSALISM'].map(
                  (rt) => (
                    <marker
                      key={rt}
                      id={`arrow-${rt}`}
                      viewBox="0 0 10 10"
                      refX="19"
                      refY="5"
                      markerWidth="6.5"
                      markerHeight="6.5"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill={getRelationshipStyle(rt).color} />
                    </marker>
                  )
                )}
              </defs>

              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {/* Directed Curved Trophic Edges */}
                {filteredLinks.map((link) => {
                  const src = simNodesRef.current.find((n) => n.speciesId === link.sourceSpeciesId);
                  const tgt = simNodesRef.current.find((n) => n.speciesId === link.targetSpeciesId);
                  if (!src || !tgt) return null;

                  const dx = tgt.x - src.x;
                  const dy = tgt.y - src.y;
                  const dr = Math.sqrt(dx * dx + dy * dy) * 1.45;
                  const d = `M ${src.x},${src.y} A ${dr},${dr} 0 0,1 ${tgt.x},${tgt.y}`;
                  const style = getRelationshipStyle(link.relationshipType);
                  const isSelected = selectedLink?.interactionId === link.interactionId;
                  const dimmed =
                    connectedIds != null &&
                    (!connectedIds.has(link.sourceSpeciesId) ||
                      (spotlightNodeId !== link.sourceSpeciesId && spotlightNodeId !== link.targetSpeciesId));

                  return (
                    <g key={link.interactionId}>
                      <path
                        d={d}
                        fill="none"
                        stroke={style.color}
                        strokeWidth={isSelected ? 3.2 : 1.75}
                        strokeDasharray={
                          link.evidenceStatus === 'INFERRED' || link.evidenceStatus === 'FOSSIL_EVIDENCE'
                            ? '5,3'
                            : undefined
                        }
                        strokeOpacity={dimmed ? 0.16 : 0.82}
                        markerEnd={`url(#arrow-${link.relationshipType})`}
                        style={{ cursor: 'pointer', transition: 'stroke-opacity 0.15s' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLink(link);
                          setSelectedNodeId(null);
                        }}
                      />
                    </g>
                  );
                })}

                {/* Species Nodes */}
                {simNodesRef.current.map((node) => {
                  const isFocus = node.speciesId === graph.focusSpeciesId;
                  const isSelected = node.speciesId === selectedNodeId;
                  const status = getLifeStatusMeta(node.lifeStatus);
                  const r = isFocus ? 14 : Math.min(13, 6.5 + Math.sqrt(node.degree) * 1.6);
                  const dimmed = connectedIds != null && !connectedIds.has(node.speciesId);

                  return (
                    <g
                      key={node.speciesId}
                      transform={`translate(${node.x}, ${node.y})`}
                      style={{ cursor: 'pointer', opacity: dimmed ? 0.25 : 1, transition: 'opacity 0.15s' }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        draggingNodeRef.current = node;
                      }}
                      onMouseEnter={() => setHoveredNodeId(node.speciesId)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNodeId(node.speciesId);
                        setSelectedLink(null);
                      }}
                      onDoubleClick={() => onRecenterSpecies?.(node.speciesId)}
                    >
                      {isFocus && (
                        <circle r={r + 5} fill="none" stroke="#3366cc" strokeWidth={2} strokeDasharray="3,2" />
                      )}
                      <circle
                        r={r}
                        fill={isFocus ? '#3366cc' : status.isExtinct ? '#5c4b37' : status.bg}
                        stroke={isSelected ? '#101418' : '#ffffff'}
                        strokeWidth={isSelected ? 2.6 : 1.8}
                      />
                      <text
                        y={r + 12}
                        textAnchor="middle"
                        fontSize={isFocus ? 11.5 : 10}
                        fontWeight={isFocus || isSelected ? 700 : 500}
                        fontStyle="italic"
                        fill="#101418"
                        stroke="#f8fafd"
                        strokeWidth={2.8}
                        paintOrder="stroke"
                      >
                        {status.isExtinct ? '†' : ''}
                        {node.scientificName}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}

          {/* Legend Strip */}
          <div
            style={{
              position: 'absolute',
              bottom: 8,
              left: 10,
              background: 'rgba(255,255,255,0.92)',
              border: '1px solid #c8ccd1',
              padding: '4px 9px',
              fontSize: '0.72rem',
              color: '#54595d',
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span>Drag nodes to pin • Scroll/buttons to zoom • Click node or arrow to inspect</span>
            <span>Dashed arrow = Fossil / Inferred evidence</span>
          </div>
        </div>

        {/* Right Side Relational Inspector */}
        <div className="network-inspector">
          {selectedLink ? (
            <div>
              <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#54595d', textTransform: 'uppercase' }}>
                Directed Biotic Interaction
              </div>
              <div style={{ margin: '8px 0 10px' }}>
                <span
                  className="rel-pill"
                  style={{
                    background: getRelationshipStyle(selectedLink.relationshipType).bg,
                    color: getRelationshipStyle(selectedLink.relationshipType).color,
                  }}
                >
                  {humanizeEnum(selectedLink.relationshipType)}
                </span>{' '}
                <span className="rel-pill" style={{ background: '#eaecf0', color: '#3a3f45' }}>
                  {humanizeEnum(selectedLink.evidenceStatus)}
                </span>
              </div>

              <div style={{ fontSize: '0.9rem', marginBottom: 10 }}>
                <div>
                  <strong>Source:</strong>{' '}
                  <WikiLink entityType="species" id={selectedLink.sourceSpeciesId} italic>
                    {nodeById.get(selectedLink.sourceSpeciesId)?.scientificName ||
                      `Species #${selectedLink.sourceSpeciesId}`}
                  </WikiLink>
                </div>
                <div style={{ color: '#54595d', margin: '3px 0' }}>
                  ↓ <em>{getRelationshipStyle(selectedLink.relationshipType).verbOut.toLowerCase()}</em>
                </div>
                <div>
                  <strong>Target:</strong>{' '}
                  <WikiLink entityType="species" id={selectedLink.targetSpeciesId} italic>
                    {nodeById.get(selectedLink.targetSpeciesId)?.scientificName ||
                      `Species #${selectedLink.targetSpeciesId}`}
                  </WikiLink>
                </div>
              </div>

              {selectedLink.ecosystemId && selectedLink.ecosystemName && (
                <div style={{ marginBottom: 6 }}>
                  <strong>Biome:</strong>{' '}
                  <WikiLink entityType="ecosystem" id={selectedLink.ecosystemId}>
                    {selectedLink.ecosystemName}
                  </WikiLink>
                </div>
              )}
              {selectedLink.intervalId && selectedLink.intervalName && (
                <div style={{ marginBottom: 8 }}>
                  <strong>Epoch:</strong>{' '}
                  <WikiLink entityType="interval" id={selectedLink.intervalId}>
                    {selectedLink.intervalName}
                  </WikiLink>
                </div>
              )}

              {selectedLink.factNote && (
                <div
                  style={{
                    background: '#f8f9fa',
                    borderLeft: '3px solid #3366cc',
                    padding: '7px 9px',
                    margin: '8px 0',
                    fontSize: '0.8rem',
                  }}
                >
                  {selectedLink.factNote}
                </div>
              )}

              {selectedLink.sources.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <strong style={{ fontSize: '0.78rem' }}>Literature Citations:</strong>
                  <ul style={{ paddingLeft: 16, margin: '4px 0', fontSize: '0.76rem', color: '#54595d' }}>
                    {selectedLink.sources.map((s) => (
                      <li key={s.sourceId}>{s.title}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : selectedNode ? (
            <div>
              <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#54595d', textTransform: 'uppercase' }}>
                Network Species Node
              </div>
              <h4 style={{ margin: '5px 0 2px', fontSize: '1.04rem', fontStyle: 'italic' }}>
                {selectedNode.scientificName}
              </h4>
              {selectedNode.commonName && (
                <div style={{ color: '#54595d', marginBottom: 6 }}>{selectedNode.commonName}</div>
              )}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <span
                  className="status-badge"
                  style={{
                    background: getLifeStatusMeta(selectedNode.lifeStatus).bg,
                    color: getLifeStatusMeta(selectedNode.lifeStatus).fg,
                  }}
                >
                  {getLifeStatusMeta(selectedNode.lifeStatus).label}
                </span>
                <span className="status-badge" style={{ background: '#eaecf0', color: '#202122' }}>
                  {selectedNode.groupName}
                </span>
              </div>

              <div style={{ fontSize: '0.82rem', marginBottom: 12 }}>
                <div>
                  <strong>Visible trophic links:</strong> {selectedNode.degree}
                </div>
                {graph.focusSpeciesId != null && (
                  <div>
                    <strong>Trophic distance:</strong>{' '}
                    {selectedNode.hopDistance === 0
                      ? 'Focal species'
                      : `${selectedNode.hopDistance}-hop ecological neighbor`}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <Link to={`/wiki/species/${selectedNode.speciesId}`} className="wiki-btn wiki-btn-primary">
                  <ExternalLink size={14} /> Open Wiki Article
                </Link>
                {onRecenterSpecies && selectedNode.speciesId !== graph.focusSpeciesId && (
                  <button
                    type="button"
                    className="wiki-btn"
                    onClick={() => onRecenterSpecies(selectedNode.speciesId)}
                  >
                    <Crosshair size={14} /> Recenter Food Web Here
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div style={{ color: '#54595d' }}>
              <strong>Interactive Food Web</strong>
              <p style={{ margin: '6px 0' }}>
                Showing <strong>{activeNodes.length}</strong> species connected by{' '}
                <strong>{filteredLinks.length}</strong> directed biotic interactions.
              </p>
              <p style={{ margin: '6px 0', fontSize: '0.8rem' }}>
                Click any species circle or directional arrow to inspect trophic evidence, ecosystems, and academic
                sources.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
