import React, { useEffect, useRef } from 'react';
import {
  BookMarked,
  BookOpen,
  ChevronRight,
  Compass,
  GitBranch,
  Languages,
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
  | 'references';

export const ARTICLE_SECTION_LABELS: Record<ArticleSectionKey, string> = {
  overview: 'Overview',
  vernacular: 'Vernacular',
  habitat: 'Habitats',
  network: 'Food Web',
  taxonomy: 'Clade Tree',
  references: 'References',
};

interface ViewMenuItem {
  key: ArticleSectionKey;
  label: string;
  color: string;
  icon: React.ReactNode;
}

const VIEW_MENU_ITEMS: ViewMenuItem[] = [
  { key: 'overview', label: 'OVERVIEW', color: '#0d9ee0', icon: <BookOpen size={36} strokeWidth={2.1} /> },
  { key: 'habitat', label: 'HABITATS', color: '#16a34a', icon: <Compass size={36} strokeWidth={2.1} /> },
  { key: 'network', label: 'FOOD WEB', color: '#ea580c', icon: <Network size={36} strokeWidth={2.1} /> },
  { key: 'taxonomy', label: 'CLADE TREE', color: '#7c3aed', icon: <GitBranch size={36} strokeWidth={2.1} /> },
  { key: 'vernacular', label: 'VERNACULAR', color: '#0891b2', icon: <Languages size={36} strokeWidth={2.1} /> },
  { key: 'references', label: 'REFERENCES', color: '#d97706', icon: <BookMarked size={36} strokeWidth={2.1} /> },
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
        <div className="swsh-fullscreen-menu" role="dialog" aria-label="Switch species view">
          {/* Top-right Close Button */}
          <button
            type="button"
            className="swsh-close-btn"
            onClick={() => onToggle(false)}
            aria-label="Close view menu"
            title="Close (Esc)"
          >
            <X size={20} strokeWidth={2.6} />
          </button>

          {/* Compact Full-Width Medallion Strip */}
          <div className="swsh-menu-stage">
            <div className="swsh-menu-heading">NATDEX • SWITCH VIEWS</div>
            <div className="swsh-medallion-grid" role="menu">
              {VIEW_MENU_ITEMS.map((item) => {
                const isActive = activeSection === item.key;
                const count = badgeFor(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    className={`swsh-medallion-btn ${isActive ? 'active' : ''}`}
                    style={{ '--medallion-color': item.color } as React.CSSProperties}
                    onClick={() => {
                      onSelectSection(item.key);
                      onToggle(false);
                    }}
                  >
                    <span className="swsh-medallion-circle">
                      <span className="swsh-pointer" aria-hidden="true">
                        <ChevronRight size={18} strokeWidth={3.2} />
                      </span>
                      <span className="swsh-medallion-icon">{item.icon}</span>
                    </span>
                    <span className="swsh-medallion-label">
                      {item.label}
                      {typeof count === 'number' && count > 0 ? ` (${count})` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        className={`radial-trigger-btn ${open ? 'open' : ''}`}
        onClick={() => onToggle(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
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
