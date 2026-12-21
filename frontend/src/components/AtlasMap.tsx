import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, Crosshair, Globe2, Minus, Plus } from 'lucide-react';
import outlines from '../assets/continents.json';
import { continents, extent, type Continent, type Habitat } from '../utils/atlas';

interface Props {
  children?: React.ReactNode;
  continent?: Continent;
  habitat?: Habitat;
  select: (continent?: Continent) => void;
}

const neutral = { x: 0, y: 0, zoom: 1 };
const clamp = (n: number, max: number) => Math.min(max, Math.max(-max, n));

export function AtlasMap({ continent, habitat, select, children }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState<Continent>();
  const [pan, setPan] = useState(neutral);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(viewport.current!);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    setPan(neutral);
    setHover(undefined);
  }, [continent]);

  const { width, height } = size;
  const [lon, lat, span, rise] = continent?.camera ?? [0, 0, 360, 178];
  const portrait = continent && width < 600 && height > 250;
  const unit = Math.min(width / span, (portrait ? height - 54 : height) / rise) * pan.zoom;
  const dx = clamp(pan.x, Math.max(0, (unit * span - width) / 2));
  const dy = clamp(pan.y, Math.max(0, (unit * rise - height) / 2));
  const left = width / 2 - (180 + lon) * unit + dx;
  const top = height / 2 - (90 - lat) * unit + dy - (portrait ? 10 : 0);
  const zoom = (factor: number) => setPan({ x: 0, y: 0, zoom: Math.min(4, Math.max(1, pan.zoom * factor)) });
  const marine = habitat && [9, 10, 11, 5].includes(habitat.id);

  return (
    <section className="atlas-map" aria-label="Interactive habitat map">
      <div className="atlas-viewport" ref={viewport} data-zoomed={pan.zoom > 1}
        onPointerDown={e => {
          drag.current = null;
          if (pan.zoom > 1) drag.current = { x: e.clientX - dx, y: e.clientY - dy, moved: false };
        }}
        onPointerMove={e => {
          if (!drag.current || !e.buttons) return;
          const x = e.clientX - drag.current.x, y = e.clientY - drag.current.y;
          if (!drag.current.moved && Math.hypot(x - dx, y - dy) < 5) return;
          drag.current.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setPan({ x, y, zoom: pan.zoom });
        }}
        onClickCapture={e => { if (drag.current?.moved && e.detail) e.stopPropagation(); }}>
        {unit > 0 && <>
          <svg className="atlas-world" aria-hidden="true" width={width} height={height}>
            <g className="atlas-camera" style={{ transform: `translate(${left}px,${top}px) scale(${unit})` }}>
              <image href="/atlas/earth.jpg" width="360" height="180" />
              <rect width="360" height="180" fill="#0b4573" opacity=".23" />
              <defs>
                <pattern id="graticule" width="15" height="15" patternUnits="userSpaceOnUse">
                  <path d="M0 15V0H15" fill="none" stroke="#b5edff" strokeOpacity=".23" strokeWidth=".15" />
                </pattern>
                {continent && <clipPath id="atlas-land"><path d={outlines[continent.name]} /></clipPath>}
              </defs>
              <rect width="360" height="180" fill="url(#graticule)" />
              <path d="M0 90H360" stroke="#cbebff" strokeWidth=".18" strokeDasharray="1 1" opacity=".6" />
              {continents.map(c => {
                const active = (continent || hover) === c;
                return <path key={c.name} d={outlines[c.name]} className="atlas-land"
                  fill={active ? '#52dfff' : '#04152b'} fillOpacity={active ? (continent ? .06 : .26) : continent ? .57 : .04}
                  stroke={active ? '#bdf6ff' : '#8ddcf588'} strokeWidth={active ? 1.6 : .65}
                  vectorEffect="non-scaling-stroke" pointerEvents={continent ? 'none' : 'auto'}
                  onMouseEnter={() => setHover(c)} onMouseLeave={() => setHover(undefined)}
                  onClick={() => select(c)} />;
              })}
              {habitat && <g clipPath={marine ? undefined : 'url(#atlas-land)'} pointerEvents="none">
                <g transform="translate(180 90) scale(1 -1)" strokeLinejoin="round" strokeLinecap="round">
                  {habitat.regions.map(({ regionId }) => {
                    const { line, points, path } = extent(habitat.id, regionId);
                    const weight = habitat.id === 5 ? 7 : habitat.id === 8 ? 2 : 3.4;
                    return line ? <g key={regionId} fill="none">
                      <polyline points={points} stroke="var(--dex-hud-lime)" strokeWidth={weight + .45} />
                      <polyline points={points} stroke="#021a32" opacity=".93" strokeWidth={weight} />
                    </g> : <path key={regionId} d={path || `M${points}Z`} fill="#02172d" fillOpacity=".68"
                      stroke="var(--dex-hud-lime)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />;
                  })}
                </g>
              </g>}
            </g>
          </svg>
          {!continent && continents.map(c => (
            <button className={`atlas-marker ${hover === c ? 'is-hot' : ''}`} key={c.name}
              style={{ left: left + (180 + c.label[0]) * unit, top: top + (90 - c.label[1]) * unit }}
              onMouseEnter={() => setHover(c)} onMouseLeave={() => setHover(undefined)}
              onFocus={() => setHover(c)} onBlur={() => setHover(undefined)} onClick={() => select(c)}>
              <span aria-hidden="true" />{c.name}
            </button>
          ))}
        </>}
      </div>
      {!continent && <nav className="atlas-shortcuts" aria-label="Choose a continent">
        {continents.map(c => <button key={c.name} onClick={() => select(c)}>{c.name}</button>)}
      </nav>}
      <div className="atlas-heading">
        {continent ? <button onClick={() => select()}><ChevronLeft size={17} /> World map</button> :
          <><h1>World Habitat Map</h1><p>Select a continent to explore its wildlife</p></>}
      </div>
      {children}
      <div className="atlas-zoom">
        <button aria-label="Zoom in" disabled={pan.zoom >= 4} onClick={() => zoom(1.5)}><Plus /></button>
        <button aria-label="Zoom out" disabled={pan.zoom <= 1} onClick={() => zoom(1 / 1.5)}><Minus /></button>
        <button aria-label="Reset view" onClick={() => setPan(neutral)}><Crosshair /></button>
      </div>
      {habitat && <div className="atlas-inset">
        <img src={habitat.image} alt="" />
        <div><strong>{habitat.name}</strong><small>Approximate record areas</small></div>
      </div>}
      <a className="atlas-credit" href="/atlas/credits.txt" target="_blank" rel="noreferrer">
        <Globe2 size={13} /> {continent ? 'Map & sound credits' : 'NASA · Natural Earth'}
      </a>
    </section>
  );
}
