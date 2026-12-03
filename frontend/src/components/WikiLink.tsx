import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { wikiApi } from '../api/client';
import type { EntityPreviewDto, EntityType, WikiLinkTarget } from '../types/wiki';
import { entityWikiPath, getLifeStatusMeta } from '../utils/taxonomyAndTime';

interface HoverContextValue {
  openPreview: (entityType: EntityType, id: number, rect: DOMRect) => void;
  scheduleClose: () => void;
}

const HoverPreviewContext = createContext<HoverContextValue>({
  openPreview: () => {},
  scheduleClose: () => {},
});

export const HoverPreviewProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preview, setPreview] = useState<EntityPreviewDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [visible, setVisible] = useState(false);

  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const activeKey = useRef<string>('');

  const clearTimers = () => {
    if (openTimer.current) window.clearTimeout(openTimer.current);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  };

  const openPreview = useCallback((entityType: EntityType, id: number, rect: DOMRect) => {
    if (entityType === 'collection') return; // Collections navigate directly
    clearTimers();

    openTimer.current = window.setTimeout(async () => {
      const cardWidth = 340;
      const cardHeight = 215;
      let left = rect.left;
      if (left + cardWidth > window.innerWidth - 16) {
        left = Math.max(12, window.innerWidth - cardWidth - 16);
      }
      let top = rect.bottom + 7;
      if (top + cardHeight > window.innerHeight - 12 && rect.top > cardHeight + 16) {
        top = rect.top - cardHeight - 7;
      }

      const key = `${entityType}:${id}`;
      activeKey.current = key;
      setCoords({ top, left });
      setVisible(true);
      setLoading(true);

      try {
        const data = await wikiApi.getPreview(entityType, id);
        if (activeKey.current === key) {
          setPreview(data);
          setLoading(false);
        }
      } catch {
        if (activeKey.current === key) {
          setVisible(false);
          setLoading(false);
        }
      }
    }, 200);
  }, []);

  const scheduleClose = useCallback(() => {
    if (openTimer.current) window.clearTimeout(openTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setVisible(false);
      setPreview(null);
    }, 180);
  }, []);

  const keepOpen = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  };

  const statusMeta = preview ? getLifeStatusMeta(preview.statusBadge) : null;

  return (
    <HoverPreviewContext.Provider value={{ openPreview, scheduleClose }}>
      {children}
      {visible && (
        <div
          className="wiki-hovercard"
          style={{ top: coords.top, left: coords.left }}
          onMouseEnter={keepOpen}
          onMouseLeave={scheduleClose}
        >
          {loading && !preview ? (
            <div style={{ color: '#54595d', fontSize: '0.82rem' }}>Loading page preview…</div>
          ) : preview ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: '#54595d', marginBottom: 2 }}>
                    {preview.taxonomyBreadcrumb}
                  </div>
                  <Link
                    to={entityWikiPath(preview.entityType, preview.id)}
                    onClick={() => setVisible(false)}
                    style={{
                      fontWeight: 700,
                      fontSize: '1rem',
                      color: '#202122',
                      fontStyle: preview.italicTitle ? 'italic' : 'normal',
                    }}
                  >
                    {preview.title}
                  </Link>
                  {preview.subtitle && (
                    <div style={{ fontSize: '0.8rem', color: '#54595d' }}>{preview.subtitle}</div>
                  )}
                </div>
                {statusMeta && preview.entityType === 'species' && (
                  <span
                    className="status-badge"
                    style={{ background: statusMeta.bg, color: statusMeta.fg }}
                  >
                    {statusMeta.code}
                  </span>
                )}
              </div>
              <p
                style={{
                  margin: '8px 0',
                  fontSize: '0.83rem',
                  color: '#202122',
                  display: '-webkit-box',
                  WebkitLineClamp: 4,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {preview.extract}
              </p>
              {preview.metaPills.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    paddingTop: 6,
                    borderTop: '1px solid #eaecf0',
                    fontSize: '0.73rem',
                    color: '#54595d',
                  }}
                >
                  {preview.metaPills.map((pill, i) => (
                    <span
                      key={i}
                      style={{
                        background: '#f8f9fa',
                        border: '1px solid #eaecf0',
                        padding: '1px 6px',
                        borderRadius: 2,
                      }}
                    >
                      {pill}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </HoverPreviewContext.Provider>
  );
};

export const WikiLink: React.FC<{
  entityType: EntityType;
  id: number;
  italic?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ entityType, id, italic, className, children }) => {
  const { openPreview, scheduleClose } = useContext(HoverPreviewContext);

  return (
    <Link
      to={entityWikiPath(entityType, id)}
      className={className}
      style={italic ? { fontStyle: 'italic' } : undefined}
      onMouseEnter={(e) => openPreview(entityType, id, e.currentTarget.getBoundingClientRect())}
      onMouseLeave={scheduleClose}
      onClick={scheduleClose}
    >
      {children}
    </Link>
  );
};

/**
 * Automatically turns mentions of related species, taxa, ecosystems, regions, and intervals
 * inside a text paragraph into interactive Wikipedia links with hover preview cards.
 */
export const AutoLinkedText: React.FC<{
  text: string;
  targets?: WikiLinkTarget[];
  selfTitle?: string;
}> = ({ text, targets, selfTitle }) => {
  if (!targets || targets.length === 0 || !text) {
    return <>{text}</>;
  }

  const validTargets = targets.filter(
    (t) => t.term && t.term.length >= 4 && (!selfTitle || t.term.toLowerCase() !== selfTitle.toLowerCase())
  );
  if (validTargets.length === 0) {
    return <>{text}</>;
  }

  const escaped = validTargets.map((t) => t.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'g');
  const lookup = new Map<string, WikiLinkTarget>();
  for (const t of validTargets) {
    lookup.set(t.term.toLowerCase(), t);
  }

  const parts = text.split(regex);
  const linkedAlready = new Set<string>();

  return (
    <>
      {parts.map((part, idx) => {
        const match = lookup.get(part.toLowerCase());
        // Wikipedia style: link only the FIRST occurrence of each term in a paragraph (avoid overlinking!)
        if (match && !linkedAlready.has(match.term.toLowerCase())) {
          linkedAlready.add(match.term.toLowerCase());
          return (
            <WikiLink
              key={idx}
              entityType={match.entityType}
              id={match.id}
              italic={match.entityType === 'species'}
            >
              {part}
            </WikiLink>
          );
        }
        if (selfTitle && part.toLowerCase() === selfTitle.toLowerCase() && idx < 4) {
          return (
            <strong key={idx} style={{ fontStyle: 'italic' }}>
              {part}
            </strong>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};
