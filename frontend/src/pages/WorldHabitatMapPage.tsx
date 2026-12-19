import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, List, MapPin } from 'lucide-react';
import { wikiApi } from '../api/client';
import { WikiLayout } from '../components/WikiLayout';
import { WikiLink } from '../components/WikiLink';
import type { HabitatAtlasDto, SpeciesSummary } from '../types/wiki';
import { getLifeStatusMeta } from '../utils/taxonomyAndTime';
import { WORLD_LANDMASS_PATHS, resolveRegionCoord } from '../utils/worldRegions';

export const WorldHabitatMapPage: React.FC = () => {
  const [atlas, setAtlas] = useState<HabitatAtlasDto | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<number | null>(null);
  const [selectedEcosystemId, setSelectedEcosystemId] = useState<number | null>(null);
  const [hoveredRegionId, setHoveredRegionId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'EXTANT' | 'EXTINCT'>('ALL');
  const [viewMode, setViewMode] = useState<'dex' | 'table'>('dex');
  const [species, setSpecies] = useState<SpeciesSummary[]>([]);
  const [loadingAtlas, setLoadingAtlas] = useState(true);
  const [loadingSpecies, setLoadingSpecies] = useState(false);

  // Load regions, ecosystems, and richness matrix once
  useEffect(() => {
    setLoadingAtlas(true);
    wikiApi
      .getHabitatAtlas()
      .then((res) => {
        setAtlas(res);
        if (res.regions.length > 0) {
          const richest = [...res.regions].sort((a, b) => b.speciesCount - a.speciesCount)[0];
          setSelectedRegionId(richest.regionId);
        }
      })
      .finally(() => setLoadingAtlas(false));
  }, []);

  // Load animals whenever selected region or habitat/biome changes
  useEffect(() => {
    if (!selectedRegionId && !selectedEcosystemId) return;
    setLoadingSpecies(true);
    wikiApi
      .listSpecies({
        regionId: selectedRegionId ?? undefined,
        ecosystemId: selectedEcosystemId ?? undefined,
        sort: 'scientific',
        limit: 200,
      })
      .then(setSpecies)
      .finally(() => setLoadingSpecies(false));
  }, [selectedRegionId, selectedEcosystemId]);

  // Matrix lookup: how many species in (ecosystemId, regionId)
  const regionCountForFilter = useMemo(() => {
    const map = new Map<number, number>();
    if (!atlas) return map;
    if (!selectedEcosystemId) {
      for (const r of atlas.regions) {
        map.set(r.regionId, r.speciesCount);
      }
    } else {
      for (const cell of atlas.matrix) {
        if (cell.ecosystemId === selectedEcosystemId) {
          map.set(cell.regionId, cell.speciesCount);
        }
      }
    }
    return map;
  }, [atlas, selectedEcosystemId]);

  // Habitats available inside the currently selected region
  const habitatsInSelectedRegion = useMemo(() => {
    if (!atlas || !selectedRegionId) return [];
    const counts = new Map<number, number>();
    for (const cell of atlas.matrix) {
      if (cell.regionId === selectedRegionId && cell.speciesCount > 0) {
        counts.set(cell.ecosystemId, cell.speciesCount);
      }
    }
    return atlas.ecosystems
      .filter((e) => counts.has(e.ecosystemId))
      .map((e) => ({ ...e, regionSpeciesCount: counts.get(e.ecosystemId) || 0 }))
      .sort((a, b) => b.regionSpeciesCount - a.regionSpeciesCount);
  }, [atlas, selectedRegionId]);

  const filteredSpecies = useMemo(() => {
    if (statusFilter === 'ALL') return species;
    if (statusFilter === 'EXTINCT') return species.filter((s) => s.lifeStatus === 'EXTINCT');
    return species.filter((s) => s.lifeStatus !== 'EXTINCT');
  }, [species, statusFilter]);

  const activeRegion = atlas?.regions.find((r) => r.regionId === selectedRegionId) || null;
  const activeEcosystem = atlas?.ecosystems.find((e) => e.ecosystemId === selectedEcosystemId) || null;
  const hoveredRegion = atlas?.regions.find((r) => r.regionId === hoveredRegionId) || null;

  return (
    <WikiLayout>
      <h1 className="wiki-page-title">World Habitat Map</h1>
      <div className="wiki-tagline">
        Click any region or habitat on the world map to explore all cataloged animals living there
      </div>

      {loadingAtlas || !atlas ? (
        <div style={{ padding: 36, color: '#4b5c6e' }}>Loading interactive world habitat map…</div>
      ) : (
        <>
          {/* Global Biome / Habitat Filter Strip */}
          <div className="lab-panel" style={{ marginBottom: 16 }}>
            <div className="lab-toolbar">
              <strong>Filter World Map by Habitat / Biome</strong>
              <span style={{ color: '#4b5c6e', fontSize: '0.78rem' }}>
                {selectedEcosystemId
                  ? `Showing regions with ${activeEcosystem?.ecosystemName}`
                  : `Showing all ${atlas.regions.length} biogeographic habitats`}
              </span>
            </div>
            <div style={{ padding: '10px 14px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                className={`filter-chip ${selectedEcosystemId === null ? 'active' : ''}`}
                onClick={() => setSelectedEcosystemId(null)}
              >
                All Habitats ({atlas.ecosystems.length})
              </button>
              {atlas.ecosystems.map((eco) => (
                <button
                  key={eco.ecosystemId}
                  type="button"
                  className={`filter-chip ${selectedEcosystemId === eco.ecosystemId ? 'active' : ''}`}
                  onClick={() => {
                    const nextEco = selectedEcosystemId === eco.ecosystemId ? null : eco.ecosystemId;
                    setSelectedEcosystemId(nextEco);
                    // If current region has 0 species in this biome, jump to richest region for this biome
                    if (nextEco) {
                      const hasCurrent = atlas.matrix.some(
                        (m) => m.ecosystemId === nextEco && m.regionId === selectedRegionId && m.speciesCount > 0
                      );
                      if (!hasCurrent) {
                        const best = atlas.matrix
                          .filter((m) => m.ecosystemId === nextEco && m.speciesCount > 0)
                          .sort((a, b) => b.speciesCount - a.speciesCount)[0];
                        if (best) setSelectedRegionId(best.regionId);
                      }
                    }
                  }}
                >
                  {eco.ecosystemName}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive World Map */}
          <div className="lab-panel" style={{ marginBottom: 18 }}>
            <div className="lab-toolbar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MapPin size={15} color="#0066ad" />
                <strong>
                  {hoveredRegion
                    ? `${hoveredRegion.regionName} — ${regionCountForFilter.get(hoveredRegion.regionId) ?? 0} species`
                    : activeRegion
                    ? `Selected: ${activeRegion.regionName}`
                    : 'Click any marker on the map'}
                </strong>
              </div>
              <span style={{ fontSize: '0.78rem', color: '#4b5c6e' }}>
                Click any circular habitat marker to inspect its fauna below
              </span>
            </div>

            <div style={{ background: 'linear-gradient(180deg, #cbe6fa 0%, #dceefb 100%)', position: 'relative' }}>
              <svg viewBox="0 0 1000 495" style={{ width: '100%', maxHeight: 420, display: 'block' }}>
                {/* Subtle latitude/longitude graticule */}
                {[125, 250, 375].map((y) => (
                  <line
                    key={`lat-${y}`}
                    x1={0}
                    y1={y}
                    x2={1000}
                    y2={y}
                    stroke="rgba(0, 102, 173, 0.12)"
                    strokeDasharray="4 4"
                  />
                ))}
                {[200, 400, 600, 800].map((x) => (
                  <line
                    key={`lon-${x}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={495}
                    stroke="rgba(0, 102, 173, 0.12)"
                    strokeDasharray="4 4"
                  />
                ))}

                {/* Continents */}
                {WORLD_LANDMASS_PATHS.map((land) => (
                  <path
                    key={land.name}
                    d={land.d}
                    fill="#f7f9f5"
                    stroke="#89a8c2"
                    strokeWidth={1.3}
                  />
                ))}

                {/* Clickable Habitat / Region Markers */}
                {atlas.regions.map((reg) => {
                  const count = regionCountForFilter.get(reg.regionId) ?? 0;
                  if (selectedEcosystemId && count === 0) return null;
                  const coord = resolveRegionCoord(reg.regionId, reg.regionName);
                  const r = Math.max(8, Math.min(22, 6 + Math.sqrt(count) * 1.15));
                  const isSelected = selectedRegionId === reg.regionId;
                  const isHovered = hoveredRegionId === reg.regionId;

                  return (
                    <g
                      key={reg.regionId}
                      transform={`translate(${coord.x}, ${coord.y})`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedRegionId(reg.regionId)}
                      onMouseEnter={() => setHoveredRegionId(reg.regionId)}
                      onMouseLeave={() => setHoveredRegionId(null)}
                    >
                      <title>{`${reg.regionName}: ${count} cataloged species`}</title>
                      {isSelected && (
                        <circle
                          r={r + 6}
                          fill="none"
                          stroke="#e53935"
                          strokeWidth={2.5}
                          strokeDasharray="6 4"
                        />
                      )}
                      <circle
                        r={isHovered ? r + 2 : r}
                        fill={isSelected ? '#e53935' : '#0d9ee0'}
                        fillOpacity={isSelected ? 0.92 : 0.84}
                        stroke="#ffffff"
                        strokeWidth={isSelected ? 2.5 : 1.8}
                      />
                      <text
                        y={3.5}
                        textAnchor="middle"
                        fontSize={count >= 100 ? 9 : 10}
                        fontWeight={800}
                        fill="#ffffff"
                        style={{ pointerEvents: 'none' }}
                      >
                        {count}
                      </text>
                      {(isSelected || isHovered) && (
                        <g transform={`translate(0, ${-r - 12})`} style={{ pointerEvents: 'none' }}>
                          <rect
                            x={-Math.min(130, reg.regionName.length * 3.7 + 12)}
                            y={-13}
                            width={Math.min(260, reg.regionName.length * 7.4 + 24)}
                            height={20}
                            rx={6}
                            fill="#0d2b45"
                            fillOpacity={0.92}
                          />
                          <text
                            y={0}
                            textAnchor="middle"
                            fontSize={10.5}
                            fontWeight={700}
                            fill="#ffffff"
                          >
                            {reg.regionName}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Region-Specific Habitat Chips */}
            {activeRegion && (
              <div
                style={{
                  padding: '10px 14px',
                  background: '#f2f8fd',
                  borderTop: '1px solid #b8d3e8',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0d3a63', marginRight: 4 }}>
                  Habitats in {activeRegion.regionName}:
                </span>
                <button
                  type="button"
                  className={`filter-chip ${selectedEcosystemId === null ? 'active' : ''}`}
                  onClick={() => setSelectedEcosystemId(null)}
                >
                  All ({activeRegion.speciesCount})
                </button>
                {habitatsInSelectedRegion.map((eco) => (
                  <button
                    key={eco.ecosystemId}
                    type="button"
                    className={`filter-chip ${selectedEcosystemId === eco.ecosystemId ? 'active' : ''}`}
                    onClick={() =>
                      setSelectedEcosystemId(
                        selectedEcosystemId === eco.ecosystemId ? null : eco.ecosystemId
                      )
                    }
                  >
                    {eco.ecosystemName} ({eco.regionSpeciesCount})
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Animals Belonging to the Selected Region / Habitat */}
          <section className="dex-grid-screen" aria-label="Animals in selected habitat">
            <div className="dex-grid-hud-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ color: '#e5f56d' }}>
                  {activeRegion ? activeRegion.regionName : 'Global'}
                  {activeEcosystem ? ` • ${activeEcosystem.ecosystemName}` : ''}
                </span>
                <span style={{ opacity: 0.8, fontSize: '0.75rem' }}>
                  {filteredSpecies.length} ANIMALS
                </span>
              </div>

              <div className="wiki-tab-group">
                <button
                  type="button"
                  className={`wiki-tab ${statusFilter === 'ALL' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('ALL')}
                >
                  All
                </button>
                <button
                  type="button"
                  className={`wiki-tab ${statusFilter === 'EXTANT' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('EXTANT')}
                >
                  Extant
                </button>
                <button
                  type="button"
                  className={`wiki-tab ${statusFilter === 'EXTINCT' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('EXTINCT')}
                >
                  † Fossil
                </button>
                <span style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.25)', margin: '0 4px' }} />
                <button
                  type="button"
                  className={`wiki-tab ${viewMode === 'dex' ? 'active' : ''}`}
                  onClick={() => setViewMode('dex')}
                >
                  <LayoutGrid size={13} /> Dex Grid
                </button>
                <button
                  type="button"
                  className={`wiki-tab ${viewMode === 'table' ? 'active' : ''}`}
                  onClick={() => setViewMode('table')}
                >
                  <List size={13} /> List
                </button>
              </div>
            </div>

            {loadingSpecies ? (
              <div style={{ padding: 28, background: '#ffffff', color: '#4b5c6e' }}>
                Loading animals in this habitat…
              </div>
            ) : filteredSpecies.length === 0 ? (
              <div style={{ padding: 28, background: '#ffffff', color: '#4b5c6e' }}>
                No animals match this filter combination. Try switching to <strong>All</strong> statuses or selecting another habitat.
              </div>
            ) : viewMode === 'dex' ? (
              <div className="dex-grid-body">
                <div className="dex-tile-grid">
                  {filteredSpecies.map((sp) => {
                    const st = getLifeStatusMeta(sp.lifeStatus);
                    return (
                      <Link key={sp.speciesId} to={`/wiki/species/${sp.speciesId}`} className="dex-tile">
                        <div>
                          {sp.primaryThumbUrl && (
                            <div className="dex-tile-thumb-wrap">
                              <img
                                src={sp.primaryThumbUrl}
                                alt={sp.scientificName}
                                className="dex-tile-thumb"
                                loading="lazy"
                                onError={(e) => {
                                  const wrap = e.currentTarget.parentElement;
                                  if (wrap) wrap.style.display = 'none';
                                }}
                              />
                            </div>
                          )}
                          <div className="dex-tile-sci">
                            {st.isExtinct ? '†' : ''}
                            {sp.scientificName}
                          </div>
                          <div className="dex-tile-common">
                            {sp.primaryCommonName || sp.genusName || 'Animalia'}
                          </div>
                        </div>
                        <div className="dex-tile-footer">
                          <span
                            className="status-badge"
                            style={{ background: st.bg, color: st.fg, fontSize: '0.64rem', padding: '1px 7px' }}
                          >
                            {st.code}
                          </span>
                          <span className="dex-tile-num">No.{String(sp.speciesId).padStart(3, '0')}</span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div style={{ padding: 12, background: '#ffffff' }}>
                <table className="wikitable" style={{ margin: 0 }}>
                  <thead>
                    <tr>
                      <th>No.</th>
                      <th>Scientific Name</th>
                      <th>Common Name</th>
                      <th>Genus</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSpecies.map((sp) => {
                      const st = getLifeStatusMeta(sp.lifeStatus);
                      return (
                        <tr key={sp.speciesId}>
                          <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#0b5c9e' }}>
                            #{String(sp.speciesId).padStart(3, '0')}
                          </td>
                          <td>
                            <WikiLink entityType="species" id={sp.speciesId} italic>
                              <strong>
                                {st.isExtinct ? '†' : ''}
                                {sp.scientificName}
                              </strong>
                            </WikiLink>
                          </td>
                          <td>{sp.primaryCommonName || '—'}</td>
                          <td>
                            {sp.genusId && sp.genusName ? (
                              <WikiLink entityType="taxon" id={sp.genusId} italic>
                                {sp.genusName}
                              </WikiLink>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <span className="status-badge" style={{ background: st.bg, color: st.fg }}>
                              {st.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </WikiLayout>
  );
};
