import React, { useState } from 'react';
import type { CitationRef } from '../types/wiki';

export const CitationRefBadges: React.FC<{
  numbers: number[];
  references: CitationRef[];
  onHighlight?: (refNum: number) => void;
}> = ({ numbers, references, onHighlight }) => {
  const [hoveredRef, setHoveredRef] = useState<CitationRef | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  if (!numbers || numbers.length === 0) return null;

  const findRef = (num: number) => references.find((r) => r.refNumber === num) || null;

  return (
    <>
      {numbers.map((num) => (
        <sup key={num} className="wiki-cite-sup">
          <a
            href={`#cite_note-${num}`}
            onClick={(e) => {
              e.preventDefault();
              const el = document.getElementById(`cite_note-${num}`);
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
              onHighlight?.(num);
            }}
            onMouseEnter={(e) => {
              const ref = findRef(num);
              if (ref) {
                const rect = e.currentTarget.getBoundingClientRect();
                setPos({
                  top: rect.bottom + 6,
                  left: Math.min(rect.left, window.innerWidth - 330),
                });
                setHoveredRef(ref);
              }
            }}
            onMouseLeave={() => setHoveredRef(null)}
          >
            [{num}]
          </a>
        </sup>
      ))}
      {hoveredRef && (
        <div
          className="wiki-hovercard"
          style={{
            top: pos.top,
            left: Math.max(12, pos.left),
            width: 315,
            pointerEvents: 'none',
            padding: '10px 12px',
          }}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#54595d', marginBottom: 3 }}>
            Reference [{hoveredRef.refNumber}]
          </div>
          <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: 4 }}>
            {hoveredRef.title}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#3a3f45' }}>{hoveredRef.citationDetails}</div>
        </div>
      )}
    </>
  );
};
