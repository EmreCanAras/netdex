import React, { useEffect, useRef } from 'react';
import {
  BookMarked,
  BookOpen,
  Compass,
  GitBranch,
  Languages,
  LayoutList,
  Network,
  Sparkles,
  X,
} from 'lucide-react';

export type ArticleSectionKey =
  | 'overview'
  | 'vernacular'
  | 'habitat'
  | 'network'
  | 'taxonomy'
  | 'references'
  | 'all';

export const ARTICLE_SECTION_LABELS: Record<ArticleSectionKey, string> = {
  overview: 'Overview',
  vernacular: 'Vernacular',
  habitat: 'Habitats',
  network: 'Food Web',
  taxonomy: 'Clade Tree',
  references: 'References',
  all: 'All Sections',
};

interface RadialNode {
  key: ArticleSectionKey;
  label: string;
  icon: React.ReactNode;
  ring: 'outer' | 'inner';
  /** Angle in degrees from top-center (0° = straight up, negative = left, positive = right) */
  angleDeg: number;
}

const RADIAL_NODES: RadialNode[] = [
  // Outer arc (3 outlined circles — matches Pokémon HOME outer ring)
  { key: 'vernacular', label: 'Vernacular', icon: <Languages size={20} />, ring: 'outer', angleDeg: -42 },
  { key: 'all', label: 'All Sections', icon: <LayoutList size={20} />, ring: 'outer', angleDeg: 0 },
  { key: 'references', label: 'References', icon: <BookMarked size={20} />, ring: 'outer', angleDeg: 42 },

  // Inner arc (4 filled teal circles — matches Pokémon HOME inner ring)
  { key: 'overview', label: 'Overview', icon: <BookOpen size={20} />, ring: 'inner', angleDeg: -56 },
  { key: 'habitat', label: 'Habitats', icon: <Compass size={20} />, ring: 'inner', angleDeg: -19 },
  { key: 'network', label: 'Food Web', icon: <Network size={20} />, ring: 'inner', angleDeg: 19 },
  { key: 'taxonomy', label: 'Clade Tree', icon: <GitBranch size={20} />, ring: 'inner', angleDeg: 56 },
];

export const SpeciesRadialMenu: React.FC<{
  activeSection: ArticleSectionKey;
  onSelectSection: (section: ArticleSectionKey) => void;
  open: boolean;
  onToggle: (next: boolean) => void;
  counts?: {
    commonNames?: number;
    occurrences?: number;
    interactions?: number;
    references?: number;
  };
}> = ({ activeSection, onSelectSection, open, onToggle, counts }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggle(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onToggle(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open, onToggle]);

  // Geometry for a 390 x 305 SVG/HTML concentric fan centered near the bottom X button
  const cx = 195;
  const cy = 266;
  const rOuter = 205;
  const rInner = 122;

  const getPos = (radius: number, angleDeg: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const badgeFor = (key: ArticleSectionKey): number | undefined => {
    if (!counts) return undefined;
    if (key === 'vernacular') return counts.commonNames;
    if (key === 'habitat') return counts.occurrences;
    if (key === 'network') return counts.interactions;
    if (key === 'references') return counts.references;
    return undefined;
  };

  return (
    <div className={`radial-trigger-bar ${open ? 'open' : ''}`} ref={containerRef}>
      {open && (
        <div className="radial-dropdown" role="menu" aria-label="Switch views menu">
          <div className="radial-sheet">
            {/* Concentric Cerulean-Ice Rings SVG */}
            <svg className="radial-rings-svg" viewBox="0 0 390 305" aria-hidden="true">
              {/* Soft concentric background bands */}
              <circle cx={cx} cy={cy} r={245} fill="none" stroke="rgba(255,255,255,0.72)" strokeWidth="10" />
              <circle cx={cx} cy={cy} r={168} fill="none" stroke="rgba(13, 158, 224, 0.16)" strokeWidth="36" />
              <circle cx={cx} cy={cy} r={88} fill="none" stroke="rgba(255,255,255,0.62)" strokeWidth="10" />
              {/* Crisp cerulean guide arcs */}
              <circle cx={cx} cy={cy} r={rOuter} fill="none" stroke="#0d9ee0" strokeWidth="1.6" />
              <circle cx={cx} cy={cy} r={rInner} fill="none" stroke="#0d9ee0" strokeWidth="1.6" />
            </svg>

            {/* Radial Nodes */}
            {RADIAL_NODES.map((node) => {
              const r = node.ring === 'outer' ? rOuter : rInner;
              const { x, y } = getPos(r, node.angleDeg);
              const isActive = activeSection === node.key;
              const count = badgeFor(node.key);
              return (
                <button
                  key={node.key}
                  type="button"
                  role="menuitem"
                  className={`radial-node radial-node-${node.ring} ${isActive ? 'active' : ''}`}
                  style={{ left: `${x}px`, top: `${y}px` }}
                  onClick={() => {
                    onSelectSection(node.key);
                    onToggle(false);
                  }}
                >
                  <span className="radial-node-label">
                    {node.label}
                    {typeof count === 'number' && count > 0 ? ` (${count})` : ''}
                  </span>
                  <span className="radial-node-circle">{node.icon}</span>
                </button>
              );
            })}

            {/* Bottom-Center Close Button */}
            <button
              type="button"
              className="radial-close-btn"
              style={{ left: `${cx}px`, top: `${cy}px` }}
              onClick={() => onToggle(false)}
              aria-label="Close switch views menu"
              title="Close"
            >
              <X size={20} strokeWidth={2.6} />
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        className={`radial-trigger-btn ${open ? 'open' : ''}`}
        onClick={() => onToggle(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="radial-trigger-dot">
          <Sparkles size={14} />
        </span>
        <span className="radial-trigger-text">
          <strong>Switch views</strong>
          <span className="radial-trigger-kicker">Current: {ARTICLE_SECTION_LABELS[activeSection]}</span>
        </span>
        <span className="radial-trigger-hint">{open ? '▾' : '▴'}</span>
      </button>
    </div>
  );
};
