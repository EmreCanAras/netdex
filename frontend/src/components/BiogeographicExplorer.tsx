import React, { useEffect, useMemo, useState } from 'react';
import { wikiApi } from '../api/client';
import type { CitationRef, CoOccurringSpeciesDto, OccurrenceDto } from '../types/wiki';
import { getLifeStatusMeta, humanizeEnum, parseTemporalExtentMa } from '../utils/taxonomyAndTime';
import { WORLD_LANDMASS_PATHS, resolveRegionCoord } from '../utils/worldRegions';
import { CitationRefBadges } from './CitationRefBadge';
import { WikiLink } from './WikiLink';

function statusPinColor(status: string, isExtinct: boolean): string {
  if (status === 'INTRODUCED') return '#d9652b';
  if (status === 'EXTIRPATED') return '#b32424';
  if (status === 'REINTRODUCED') return '#008080';
  if (status === 'QUESTIONABLE' || status === 'PROBABLE') return '#72777d';
  return isExtinct ? '#7a5230' : '#14866d';
}

export const BiogeographicExplorer: React.FC<{
  speciesId: number;
  scientificName: string;
  isExtinct: boolean;
  occurrences: OccurrenceDto[];
  references: CitationRef[];
  onHighlightCite?: (num: number) => void;
}> = ({ speciesId, scientificName, isExtinct, occurrences, references, onHighlightCite }) => {
  const [selectedEcoId, setSelectedEcoId] = useState<number | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<number | null>(null);
  const [neighbors, setNeighbors] = useState<CoOccurringSpeciesDto[]>([]);
  const [loadingNeighbors, setLoadingNeighbors] = useState(false);

  const distinctEcosystems = useMemo(() => {
    const map = new Map<number, string>();
    for (const o of occurrences) map.set(o.ecosystemId, o.ecosystemName);
    return Array.from(map.entries());
  }, [occurrences]);

  const filteredOccurrences = useMemo(() => {
    return occurrences.filter((o) => {
      if (selectedEcoId != null && o.ecosystemId !== selectedEcoId) return false;
      if (selectedRegionId != null && o.regionId !== selectedRegionId) return false;
      return true;
    });
  }, [occurrences, selectedEcoId, selectedRegionId]);

  // Group occurrences by region for map markers
  const regionPins = useMemo(() => {
    const map = new Map<
      number,
      {
        regionId: number;
        regionName: string;
        statuses: Set<string>;
        ecosystems: Set<string>;
        intervals: Set<string>;
        count: number;
      }
    >();
    for (const o of occurrences) {
      if (selectedEcoId != null && o.ecosystemId !== selectedEcoId) continue;
      const entry = map.get(o.regionId) || {
        regionId: o.regionId,
        regionName: o.regionName,
        statuses: new Set<string>(),
        ecosystems: new Set<string>(),
        intervals: new Set<string>(),
        count: 0,
      };
      entry.statuses.add(o.occurrenceStatus);
      entry.ecosystems.add(o.ecosystemName);
      entry.intervals.add(`${o.intervalName} (${o.temporalExtent})`);
      entry.count++;
      map.set(o.regionId, entry);
    }
    return Array.from(map.values());
  }, [occurrences, selectedEcoId]);

  // Load co-occurring neighbor fauna sharing the habitat & region!
  useEffect(() => {
    if (occurrences.length === 0) {
      setNeighbors([]);
      return;
    }
    let cancelled = false;
    setLoadingNeighbors(true);
    wikiApi
      .getCoOccurring(speciesId, selectedEcoId ?? undefined, selectedRegionId ?? undefined)
      .then((res) => {
        if (!cancelled) {
          setNeighbors(res);
          setLoadingNeighbors(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingNeighbors(false);
      });
    return () => {
      cancelled = true;
    };
  }, [speciesId, selectedEcoId, selectedRegionId, occurrences.length]);

  if (occurrences.length === 0) {
    return (
      <div className="lab-panel" style={{ padding: 18, color: '#54595d' }}>
        No spatiotemporal habitat occurrences recorded yet for <i>{scientificName}</i>. Use the{' '}
        <strong>Edit &amp; Contribute</strong> tab to add biogeographic records.
      </div>
    );
  }

  return (
    <div className="lab-panel">
      {/* Ecosystem Filter Toolbar */}
      <div className="lab-toolbar">
        <div className="lab-filter-group">
          <strong>Filter by Biome (IUCN GET):</strong>
          <button
            type="button"
            className={`filter-chip ${selectedEcoId === null ? 'active' : ''}`}
            onClick={() => setSelectedEcoId(null)}
          >
            All Biomes ({distinctEcosystems.length})
          </button>
          {distinctEcosystems.map(([ecoId, ecoName]) => (
            <button
              key={ecoId}
              type="button"
              className={`filter-chip ${selectedEcoId === ecoId ? 'active' : ''}`}
              onClick={() => setSelectedEcoId(selectedEcoId === ecoId ? null : ecoId)}
              title={ecoName}
            >
              {ecoName.length > 34 ? ecoName.slice(0, 32) + '…' : ecoName}
            </button>
          ))}
        </div>

        {selectedRegionId !== null && (
          <button type="button" className="wiki-btn wiki-btn-sm" onClick={() => setSelectedRegionId(null)}>
            Clear region selection
          </button>
        )}
      </div>

      {/* Interactive Cartographic World Distribution Map */}
      <div style={{ background: '#e6eff8', borderBottom: '1px solid #c8ccd1', position: 'relative' }}>
        <svg viewBox="0 0 1000 495" style={{ width: '100%', height: 'auto', maxHeight: 370, display: 'block' }}>
          {/* Latitude & Longitude Graticules */}
          {[100, 200, 250, 300, 400].map((y) => (
            <line
              key={`lat-${y}`}
              x1={0}
              y1={y}
              x2={1000}
              y2={y}
              stroke={y === 250 ? '#9ab3cc' : '#cfe0ef'}
              strokeDasharray={y === 250 ? '4,3' : '2,4'}
              strokeWidth={y === 250 ? 1.1 : 0.8}
            />
          ))}
          {[166, 333, 500, 666, 833].map((x) => (
            <line
              key={`lon-${x}`}
              x1={x}
              y1={0}
              x2={x}
              y2={495}
              stroke="#cfe0ef"
              strokeDasharray="2,4"
              strokeWidth={0.8}
            />
          ))}

          {/* World Continents */}
          {WORLD_LANDMASS_PATHS.map((land) => (
            <path
              key={land.name}
              d={land.d}
              fill="#f4f3ee"
              stroke="#9da8b3"
              strokeWidth={1.3}
              strokeLinejoin="round"
            />
          ))}

          {/* Cosmopolitan halo if regionId === 1 is present */}
          {regionPins.some((p) => p.regionId === 1) && (
            <ellipse
              cx={500}
              cy={245}
              rx={445}
              ry={185}
              fill="rgba(51, 102, 204, 0.06)"
              stroke="#3366cc"
              strokeDasharray="6,4"
              strokeWidth={1.5}
            />
          )}

          {/* Region Occurrence Pins */}
          {regionPins.map((pin) => {
            const coord = resolveRegionCoord(pin.regionId, pin.regionName);
            const primaryStatus = Array.from(pin.statuses)[0] || 'CONFIRMED';
            const fill = statusPinColor(primaryStatus, isExtinct);
            const isSelected = selectedRegionId === pin.regionId;

            return (
              <g
                key={pin.regionId}
                transform={`translate(${coord.x}, ${coord.y})`}
                style={{ cursor: 'pointer' }}
                onClick={() => setSelectedRegionId(isSelected ? null : pin.regionId)}
              >
                <title>
                  {`${pin.regionName}\nStatus: ${Array.from(pin.statuses).join(', ')}\nBiomes: ${Array.from(pin.ecosystems).join('; ')}`}
                </title>
                <circle r={isSelected ? 18 : 13} fill={fill} fillOpacity={0.22} />
                <circle
                  r={isSelected ? 9.5 : 7}
                  fill={fill}
                  stroke="#ffffff"
                  strokeWidth={isSelected ? 2.6 : 1.8}
                />
                <text
                  y={-11}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={isSelected ? 700 : 600}
                  fill="#101418"
                  stroke="#ffffff"
                  strokeWidth={2.8}
                  paintOrder="stroke"
                >
                  {coord.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Map Legend */}
        <div
          style={{
            position: 'absolute',
            bottom: 8,
            left: 10,
            background: 'rgba(255,255,255,0.93)',
            border: '1px solid #c8ccd1',
            padding: '4px 10px',
            fontSize: '0.73rem',
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>
            <strong style={{ color: isExtinct ? '#7a5230' : '#14866d' }}>●</strong>{' '}
            {isExtinct ? 'Confirmed Fossil Locality' : 'Confirmed Native'}
          </span>
          <span>
            <strong style={{ color: '#d9652b' }}>●</strong> Introduced
          </span>
          <span>
            <strong style={{ color: '#008080' }}>●</strong> Reintroduced
          </span>
          <span>
            <strong style={{ color: '#b32424' }}>●</strong> Extirpated
          </span>
          <span style={{ color: '#54595d' }}>Click any map pin to filter &amp; inspect co-occurring fauna</span>
        </div>
      </div>

      {/* Bottom Split: Occurrence Records Table + Co-Occurring Ecological Neighbors */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 0.95fr', gap: 0 }}>
        <div style={{ padding: '12px 16px', borderRight: '1px solid #eaecf0', overflowX: 'auto' }}>
          <div style={{ fontWeight: 700, fontSize: '0.86rem', marginBottom: 8 }}>
            Spatiotemporal &amp; Biome Occurrences ({filteredOccurrences.length})
          </div>
          <table className="wikitable" style={{ margin: 0 }}>
            <thead>
              <tr>
                <th>IUCN Ecosystem / Paleo-Biome</th>
                <th>Biogeographic Region</th>
                <th>Geological Interval</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredOccurrences.map((occ) => {
                const parsedMa = parseTemporalExtentMa(occ.temporalExtent);
                return (
                  <tr key={occ.occurrenceId}>
                    <td>
                      <WikiLink entityType="ecosystem" id={occ.ecosystemId}>
                        {occ.ecosystemName}
                      </WikiLink>
                    </td>
                    <td>
                      <WikiLink entityType="region" id={occ.regionId}>
                        {occ.regionName}
                      </WikiLink>
                    </td>
                    <td>
                      <WikiLink entityType="interval" id={occ.intervalId}>
                        {occ.intervalName}
                      </WikiLink>
                      <div style={{ fontSize: '0.74rem', color: '#54595d' }}>
                        {parsedMa ? `${parsedMa.startMa}–${parsedMa.endMa} Ma` : occ.temporalExtent}
                      </div>
                    </td>
                    <td>
                      <span
                        className="status-badge"
                        style={{
                          background: statusPinColor(occ.occurrenceStatus, isExtinct),
                          color: '#ffffff',
                        }}
                      >
                        {humanizeEnum(occ.occurrenceStatus)}
                      </span>
                      <CitationRefBadges
                        numbers={occ.citationNumbers}
                        references={references}
                        onHighlight={onHighlightCite}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Co-Occurring Species Panel */}
        <div style={{ padding: '12px 16px', background: '#ffffff' }}>
          <div style={{ fontWeight: 700, fontSize: '0.86rem', marginBottom: 4 }}>
            Co-occurring Fauna in Shared Habitat &amp; Region
          </div>
          <div style={{ fontSize: '0.76rem', color: '#54595d', marginBottom: 10 }}>
            Species sharing the same ecosystem and biogeographic zone with <i>{scientificName}</i>:
          </div>

          {loadingNeighbors ? (
            <div style={{ fontSize: '0.82rem', color: '#54595d' }}>Querying sympatric fauna…</div>
          ) : neighbors.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#54595d' }}>
              No sympatric animal records for this specific filter combination.
            </div>
          ) : (
            <div style={{ maxHeight: 275, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {neighbors.slice(0, 22).map((nb) => {
                const st = getLifeStatusMeta(nb.lifeStatus);
                return (
                  <div
                    key={`${nb.speciesId}-${nb.ecosystemId}-${nb.regionId}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      padding: '5px 8px',
                      border: '1px solid #eaecf0',
                      borderRadius: 2,
                      fontSize: '0.82rem',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <WikiLink entityType="species" id={nb.speciesId} italic>
                        {nb.scientificName}
                      </WikiLink>
                      {nb.commonName && (
                        <span style={{ color: '#54595d', marginLeft: 5 }}>({nb.commonName})</span>
                      )}
                      <div style={{ fontSize: '0.72rem', color: '#72777d' }}>
                        {nb.regionName} • {nb.intervalName}
                      </div>
                    </div>
                    <span className="status-badge" style={{ background: st.bg, color: st.fg }}>
                      {st.code}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
