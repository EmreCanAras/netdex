import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  GitBranch,
  Home,
  LayoutGrid,
  ListTree,
  MapPin,
  Menu,
  Network,
  PlusCircle,
  Search,
  Shuffle,
} from 'lucide-react';
import { wikiApi } from '../api/client';
import type { SearchResultItem } from '../types/wiki';
import { entityWikiPath, getLifeStatusMeta } from '../utils/taxonomyAndTime';

export interface TocItem {
  id: string;
  label: string;
  indent?: boolean;
}

export const WikiLayout: React.FC<{
  toc?: TocItem[];
  articleTitle?: string;
  activeTocId?: string;
  onSelectToc?: (id: string) => void;
  lockViewport?: boolean;
  children: React.ReactNode;
}> = ({ toc, articleTitle, activeTocId, onSelectToc, lockViewport, children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [labsOpen, setLabsOpen] = useState(true);
  const [tocOpen, setTocOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  // Keyboard shortcut '/' to focus Wikipedia search bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close autocomplete on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Debounced instant search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0 || (trimmed.length < 2 && /^[\x00-\x7F]+$/.test(trimmed))) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await wikiApi.search(trimmed, undefined, 12);
        setResults(res);
        setDropdownOpen(true);
        setActiveIndex(-1);
      } catch {
        setResults([]);
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query]);

  const handleSelectResult = (item: SearchResultItem) => {
    setDropdownOpen(false);
    setQuery('');
    navigate(entityWikiPath(item.entityType, item.id));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeIndex >= 0 && results[activeIndex]) {
      handleSelectResult(results[activeIndex]);
    } else if (results.length > 0) {
      handleSelectResult(results[0]);
    } else if (query.trim()) {
      setDropdownOpen(false);
      navigate(`/wiki/species?q=${encodeURIComponent(query.trim())}`);
    }
  };

  const handleRandomSpecies = async () => {
    try {
      const { speciesId } = await wikiApi.getRandomSpeciesId();
      navigate(`/wiki/species/${speciesId}`);
    } catch {
      navigate('/wiki/species/1');
    }
  };

  return (
    <div>
      {/* Top Sticky Kalos × Wikipedia Header */}
      <header className="wiki-header">
        <Link to="/" className="wiki-brand">
          <div className="wiki-globe" aria-hidden="true">
            <svg viewBox="0 0 36 36" width="24" height="24">
              <polygon points="18,3 32,13 27,31 9,31 4,13" fill="#0d2238" stroke="#e5f56d" strokeWidth="2" />
              <polygon points="18,6 18,28 11,27 7,15" fill="#e53935" />
              <polygon points="18,6 29,15 25,27 18,28" fill="#1e88e5" />
              <circle cx="18" cy="18" r="4.5" fill="#ffffff" />
            </svg>
          </div>
          <div className="wiki-wordmark">
            <span className="wiki-wordmark-title">NatDex</span>
            <span className="wiki-wordmark-sub">Natural History Encyclopedia</span>
          </div>
        </Link>

        {/* Global Instant Search */}
        <div className="wiki-search-container" ref={containerRef}>
          <form className="wiki-search-box" onSubmit={handleSearchSubmit}>
            <Search size={16} className="wiki-search-icon" />
            <input
              ref={searchInputRef}
              type="text"
              className="wiki-search-input"
              placeholder="Search NatDex (species, vernacular names, clades, biomes, epochs)…"
              value={query}
              onFocus={() => results.length > 0 && setDropdownOpen(true)}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIndex((i) => Math.min(i + 1, results.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIndex((i) => Math.max(i - 1, -1));
                } else if (e.key === 'Escape') {
                  setDropdownOpen(false);
                }
              }}
            />
            <span className="wiki-search-shortcut" title="Press / to search">
              /
            </span>
            <button type="submit" className="wiki-search-btn">
              Search
            </button>
          </form>

          {dropdownOpen && results.length > 0 && (
            <div className="wiki-search-dropdown">
              {results.map((item, idx) => {
                const isSpecies = item.entityType === 'species';
                const statusMeta = isSpecies ? getLifeStatusMeta(item.badge) : null;
                return (
                  <div
                    key={`${item.entityType}-${item.id}`}
                    className={`wiki-search-item ${idx === activeIndex ? 'active' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectResult(item);
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                        <span style={{ fontStyle: isSpecies ? 'italic' : 'normal' }}>{item.title}</span>
                        {item.subtitle && item.subtitle !== item.title && (
                          <span style={{ fontWeight: 400, color: '#54595d', marginLeft: 6 }}>
                            — {item.subtitle}
                          </span>
                        )}
                      </div>
                      {item.snippet && (
                        <div
                          style={{
                            fontSize: '0.76rem',
                            color: '#54595d',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: 380,
                          }}
                        >
                          {item.snippet}
                        </div>
                      )}
                    </div>
                    <span
                      className="status-badge"
                      style={
                        statusMeta
                          ? { background: statusMeta.bg, color: statusMeta.fg }
                          : { background: '#eaecf0', color: '#3a3f45' }
                      }
                    >
                      {statusMeta ? statusMeta.code : item.entityType.toUpperCase()}
                    </span>
                  </div>
                );
              })}
              <div
                style={{
                  padding: '7px 12px',
                  fontSize: '0.78rem',
                  background: '#f8f9fa',
                  color: '#3366cc',
                  cursor: 'pointer',
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setDropdownOpen(false);
                  navigate(`/wiki/species?q=${encodeURIComponent(query.trim())}`);
                }}
              >
                Search full species catalog for “{query.trim()}” →
              </div>
            </div>
          )}
        </div>

        {/* Right Quick Tools */}
        <div className="wiki-header-actions">
          <button type="button" className="wiki-btn" onClick={handleRandomSpecies} title="Open a random species article">
            <Shuffle size={15} />
            <span>Random species</span>
          </button>
          <Link to="/wiki/new" className="wiki-btn wiki-btn-primary">
            <PlusCircle size={15} />
            <span>New article</span>
          </Link>
        </div>
      </header>

      {/* Main Two-Column Encyclopedia Shell */}
      <div className={`wiki-shell ${sidebarOpen ? '' : 'sidebar-collapsed'} ${lockViewport ? 'viewport-locked' : ''}`}>
        <nav
          className={`wiki-sidebar ${sidebarOpen ? '' : 'collapsed'}`}
          aria-label="Encyclopedia navigation"
        >
          <div className="wiki-sidebar-top-row">
            <span className="wiki-sidebar-group-label" style={{ marginBottom: 0 }}>
              MAIN
            </span>
            <button
              type="button"
              className="wiki-header-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              <Menu size={16} />
            </button>
          </div>

          {/* Collapsible Interactive Labs Tree Group (with hover flyout when collapsed) */}
          <div className="wiki-sidebar-tree-group">
            <button
              type="button"
              className={`wiki-nav-link wiki-nav-group-toggle ${
                location.pathname.startsWith('/explore/') ? 'active' : ''
              }`}
              onClick={() => setLabsOpen((v) => !v)}
              title="Interactive Labs"
            >
              <span className="wiki-nav-icon">
                <LayoutGrid size={18} />
              </span>
              <span className="wiki-nav-label">Interactive Labs</span>
              <span className="wiki-nav-chevron">
                {labsOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </span>
            </button>

            {(labsOpen || !sidebarOpen) && (
              <ul className="wiki-nav-tree">
                <li>
                  <Link
                    to="/explore/map"
                    className={`wiki-nav-sublink ${location.pathname === '/explore/map' ? 'active' : ''}`}
                  >
                    <MapPin size={14} />
                    <span>World habitat map</span>
                  </Link>
                </li>
                <li>
                  <Link
                    to="/explore/network"
                    className={`wiki-nav-sublink ${location.pathname === '/explore/network' ? 'active' : ''}`}
                  >
                    <Network size={14} />
                    <span>Food web studio</span>
                  </Link>
                </li>
                <li>
                  <Link
                    to="/explore/habitats"
                    className={`wiki-nav-sublink ${location.pathname === '/explore/habitats' ? 'active' : ''}`}
                  >
                    <Compass size={14} />
                    <span>Habitat &amp; atlas</span>
                  </Link>
                </li>
                <li>
                  <Link
                    to="/explore/taxonomy"
                    className={`wiki-nav-sublink ${location.pathname === '/explore/taxonomy' ? 'active' : ''}`}
                  >
                    <GitBranch size={14} />
                    <span>Tree of life</span>
                  </Link>
                </li>
              </ul>
            )}
          </div>

          <ul className="wiki-nav-list">
            <li>
              <Link
                to="/"
                className={`wiki-nav-link ${location.pathname === '/' ? 'active' : ''}`}
                title="Main page"
              >
                <span className="wiki-nav-icon">
                  <Home size={18} />
                </span>
                <span className="wiki-nav-label">Main page</span>
              </Link>
            </li>
            <li>
              <Link
                to="/wiki/species"
                className={`wiki-nav-link ${location.pathname === '/wiki/species' ? 'active' : ''}`}
                title="All species A–Z"
              >
                <span className="wiki-nav-icon">
                  <ListTree size={18} />
                </span>
                <span className="wiki-nav-label">All species A–Z</span>
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={handleRandomSpecies}
                className="wiki-nav-link"
                title="Random species"
              >
                <span className="wiki-nav-icon">
                  <Shuffle size={18} />
                </span>
                <span className="wiki-nav-label">Random species</span>
              </button>
            </li>
            <li>
              <Link
                to="/wiki/new"
                className={`wiki-nav-link ${location.pathname === '/wiki/new' ? 'active' : ''}`}
                title="Contribute species"
              >
                <span className="wiki-nav-icon">
                  <PlusCircle size={18} />
                </span>
                <span className="wiki-nav-label">Contribute species</span>
              </Link>
            </li>
          </ul>

          {toc && toc.length > 0 && (
            <>
              <div className="wiki-sidebar-group-label" style={{ marginTop: 18 }}>
                ARTICLE
              </div>
              <div className="wiki-sidebar-tree-group">
                <button
                  type="button"
                  className="wiki-nav-link wiki-nav-group-toggle active"
                  onClick={() => setTocOpen((v) => !v)}
                  title="Table of Contents"
                >
                  <span className="wiki-nav-icon">
                    <BookOpen size={18} />
                  </span>
                  <span className="wiki-nav-label">Contents</span>
                  <span className="wiki-nav-chevron">
                    {tocOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </span>
                </button>

                {(tocOpen || !sidebarOpen) && (
                  <ul className="wiki-nav-tree">
                    {articleTitle && !onSelectToc && (
                      <li>
                        <a href="#top" className="wiki-nav-sublink active">
                          <span>(Top)</span>
                        </a>
                      </li>
                    )}
                    {toc.map((item) => (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          className={`wiki-nav-sublink ${activeTocId === item.id ? 'active' : ''}`}
                          style={item.indent ? { paddingLeft: 18, opacity: 0.85 } : undefined}
                          onClick={
                            onSelectToc
                              ? (e) => {
                                  e.preventDefault();
                                  onSelectToc(item.id);
                                }
                              : undefined
                          }
                        >
                          <span>{item.label}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </nav>

        <div className="wiki-content-wrap">
          <main id="top" className="wiki-paper">
            {children}
            {!lockViewport && (
              <footer
                style={{
                  marginTop: 42,
                  paddingTop: 14,
                  borderTop: '1px solid #eaecf0',
                  fontSize: '0.78rem',
                  color: '#54595d',
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div>
                  <strong>NatDex</strong> — Kingdom Animalia 3NF Relational Encyclopedia (PostgreSQL 16 + Spring Boot JDBC).
                  Data reconciled from Catalogue of Life XR, GBIF, Wikidata, IUCN GET v2.1, PBDB, GloBI &amp; Mangal.
                </div>
                <div>Hover any internal blue link for a live Wikipedia Page Preview.</div>
              </footer>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
