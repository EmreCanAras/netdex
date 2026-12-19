import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutGrid, List, Plus } from 'lucide-react';
import { wikiApi } from '../api/client';
import { CladeTreeExplorer } from '../components/CladeTreeExplorer';
import { EcologicalNetworkGraph } from '../components/EcologicalNetworkGraph';
import { WikiLayout } from '../components/WikiLayout';
import { WikiLink } from '../components/WikiLink';
import type {
  CoOccurringSpeciesDto,
  HabitatAtlasDto,
  LookupsDto,
  NetworkGraphDto,
  ReferenceSourceDto,
  SpeciesSummary,
} from '../types/wiki';
import { getLifeStatusMeta, humanizeEnum } from '../utils/taxonomyAndTime';
import { WORLD_LANDMASS_PATHS, resolveRegionCoord } from '../utils/worldRegions';

// 1. All Species Encyclopedia Directory (/wiki/species)
export const SpeciesDirectoryPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [lookups, setLookups] = useState<LookupsDto | null>(null);
  const [species, setSpecies] = useState<SpeciesSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'dex' | 'table'>('dex');

  const q = searchParams.get('q') || '';
  const lifeStatus = searchParams.get('lifeStatus') || '';
  const ecosystemId = searchParams.get('ecosystemId') || '';
  const regionId = searchParams.get('regionId') || '';
  const sort = searchParams.get('sort') || 'scientific';

  useEffect(() => {
    wikiApi.getLookups().then(setLookups).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    wikiApi
      .listSpecies({
        q: q || undefined,
        lifeStatus: lifeStatus || undefined,
        ecosystemId: ecosystemId ? Number(ecosystemId) : undefined,
        regionId: regionId ? Number(regionId) : undefined,
        sort,
        limit: 120,
      })
      .then(setSpecies)
      .finally(() => setLoading(false));
  }, [q, lifeStatus, ecosystemId, regionId, sort]);

  const updateParam = (key: string, val: string) => {
    const next = new URLSearchParams(searchParams);
    if (val) next.set(key, val);
    else next.delete(key);
    setSearchParams(next);
  };

  return (
    <WikiLayout>
      <h1 className="wiki-page-title">Index of Animalia Species</h1>
      <div className="wiki-tagline">
        Multi-faceted encyclopedia index across extant biodiversity and deep-time paleobiology
      </div>

      {/* Filter Bar */}
      <div className="lab-panel" style={{ padding: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 10 }}>
          <div>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: 3 }}>
              Filter by Name
            </label>
            <input
              className="wiki-input"
              placeholder="Binomial or vernacular…"
              value={q}
              onChange={(e) => updateParam('q', e.target.value)}
            />
          </div>
          <div>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: 3 }}>
              Conservation / Fossil Status
            </label>
            <select
              className="wiki-select"
              value={lifeStatus}
              onChange={(e) => updateParam('lifeStatus', e.target.value)}
            >
              <option value="">All statuses</option>
              {lookups?.lifeStatuses.map((s) => (
                <option key={s} value={s}>
                  {humanizeEnum(s)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: 3 }}>
              IUCN Ecosystem / Biome
            </label>
            <select
              className="wiki-select"
              value={ecosystemId}
              onChange={(e) => updateParam('ecosystemId', e.target.value)}
            >
              <option value="">All ecosystems</option>
              {lookups?.ecosystems.map((e) => (
                <option key={e.ecosystemId} value={e.ecosystemId}>
                  {e.ecosystemName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: 3 }}>
              Biogeographic Region
            </label>
            <select
              className="wiki-select"
              value={regionId}
              onChange={(e) => updateParam('regionId', e.target.value)}
            >
              <option value="">All regions</option>
              {lookups?.regions.map((r) => (
                <option key={r.regionId} value={r.regionId}>
                  {r.regionName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: 3 }}>
              Sort Order
            </label>
            <select className="wiki-select" value={sort} onChange={(e) => updateParam('sort', e.target.value)}>
              <option value="scientific">Alphabetical (A–Z)</option>
              <option value="interactions">Most Connected in Food Web</option>
              <option value="occurrences">Widest Habitat Distribution</option>
              <option value="recent">Recently Added</option>
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 24, color: '#4b5c6e' }}>Querying NatDex species catalog…</div>
      ) : (
        <section className="dex-grid-screen" aria-label="NatDex species index">
          <div className="dex-grid-hud-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ color: '#e5f56d' }}>NATDEX CATALOG</span>
              <span style={{ opacity: 0.78, fontSize: '0.75rem' }}>{species.length} ENTRIES SHOWN</span>
            </div>
            <div className="wiki-tab-group">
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
                <List size={13} /> Wiki Table
              </button>
            </div>
          </div>

          {viewMode === 'dex' ? (
            <div className="dex-grid-body">
              <div className="dex-tile-grid">
                {species.map((sp) => {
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
                    <th>Genus &amp; Clade</th>
                    <th>Life Status</th>
                    <th>Trophic Links</th>
                    <th>Occurrences</th>
                  </tr>
                </thead>
                <tbody>
                  {species.map((sp) => {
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
                          {sp.parentTaxonName && (
                            <span style={{ color: '#4b5c6e', fontSize: '0.78rem' }}> ({sp.parentTaxonName})</span>
                          )}
                        </td>
                        <td>
                          <span className="status-badge" style={{ background: st.bg, color: st.fg }}>
                            {st.label}
                          </span>
                        </td>
                        <td>{sp.interactionCount}</td>
                        <td>{sp.occurrenceCount}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </WikiLayout>
  );
};

// 2. Global Ecological Network Studio (/explore/network)
export const GlobalNetworkStudioPage: React.FC = () => {
  const navigate = useNavigate();
  const [lookups, setLookups] = useState<LookupsDto | null>(null);
  const [ecosystemId, setEcosystemId] = useState<string>('');
  const [intervalId, setIntervalId] = useState<string>('');
  const [maxEdges, setMaxEdges] = useState<number>(140);
  const [graph, setGraph] = useState<NetworkGraphDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    wikiApi.getLookups().then(setLookups).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    wikiApi
      .getGlobalNetwork({
        ecosystemId: ecosystemId ? Number(ecosystemId) : undefined,
        intervalId: intervalId ? Number(intervalId) : undefined,
        maxEdges,
      })
      .then(setGraph)
      .finally(() => setLoading(false));
  }, [ecosystemId, intervalId, maxEdges]);

  return (
    <WikiLayout>
      <h1 className="wiki-page-title">Global Ecological Network &amp; Food Web Studio</h1>
      <div className="wiki-tagline">
        Interactive force-directed trophic explorer across GloBI, Mangal, and Paleobiology records
      </div>

      <div className="lab-panel" style={{ padding: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: 3 }}>
              Scope by Biome (IUCN GET)
            </label>
            <select className="wiki-select" value={ecosystemId} onChange={(e) => setEcosystemId(e.target.value)}>
              <option value="">Global (Top High-Degree Trophic Hubs)</option>
              {lookups?.ecosystems.map((e) => (
                <option key={e.ecosystemId} value={e.ecosystemId}>
                  {e.ecosystemName} ({e.interactionCount} interactions)
                </option>
              ))}
            </select>
          </div>

          <div style={{ flex: 1, minWidth: 200 }}>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: 3 }}>
              Scope by Geological Interval
            </label>
            <select className="wiki-select" value={intervalId} onChange={(e) => setIntervalId(e.target.value)}>
              <option value="">All epochs</option>
              {lookups?.intervals
                .filter((ti) => ti.interactionCount > 0)
                .map((ti) => (
                  <option key={ti.intervalId} value={ti.intervalId}>
                    {ti.intervalName} ({ti.interactionCount} links)
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: 3 }}>
              Max Edges Rendered
            </label>
            <select
              className="wiki-select"
              value={maxEdges}
              onChange={(e) => setMaxEdges(Number(e.target.value))}
            >
              <option value={80}>80 edges (Focused)</option>
              <option value={140}>140 edges (Balanced)</option>
              <option value={220}>220 edges (Dense Web)</option>
            </select>
          </div>
        </div>
      </div>

      {loading || !graph ? (
        <div style={{ padding: 36, color: '#54595d' }}>Constructing biotic interaction network…</div>
      ) : (
        <EcologicalNetworkGraph
          graph={graph}
          height={560}
          onRecenterSpecies={(sid) => navigate(`/wiki/species/${sid}`)}
        />
      )}
    </WikiLayout>
  );
};

// 3. Global Habitat & Biogeographic Co-Occurrence Atlas (/explore/habitats)
export const HabitatAtlasPage: React.FC = () => {
  const [atlas, setAtlas] = useState<HabitatAtlasDto | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ ecoId: number; regId: number } | null>(null);
  const [nicheSpecies, setNicheSpecies] = useState<CoOccurringSpeciesDto[]>([]);
  const [loadingNiche, setLoadingNiche] = useState(false);

  useEffect(() => {
    wikiApi.getHabitatAtlas().then((res) => {
      setAtlas(res);
      if (res.matrix.length > 0) {
        const richest = [...res.matrix].sort((a, b) => b.speciesCount - a.speciesCount)[0];
        setSelectedCell({ ecoId: richest.ecosystemId, regId: richest.regionId });
      }
    });
  }, []);

  useEffect(() => {
    if (!selectedCell) return;
    setLoadingNiche(true);
    wikiApi
      .getNicheOccurrences(selectedCell.ecoId, selectedCell.regId)
      .then(setNicheSpecies)
      .finally(() => setLoadingNiche(false));
  }, [selectedCell]);

  const cellLookup = useMemo(() => {
    const map = new Map<string, number>();
    atlas?.matrix.forEach((c) => map.set(`${c.ecosystemId}:${c.regionId}`, c.speciesCount));
    return map;
  }, [atlas]);

  const maxCellCount = useMemo(
    () => Math.max(1, ...(atlas?.matrix.map((m) => m.speciesCount) || [1])),
    [atlas]
  );

  if (!atlas) {
    return (
      <WikiLayout>
        <div style={{ padding: 36, color: '#54595d' }}>Loading global habitat &amp; biogeographic atlas…</div>
      </WikiLayout>
    );
  }

  const activeEco = atlas.ecosystems.find((e) => e.ecosystemId === selectedCell?.ecoId);
  const activeReg = atlas.regions.find((r) => r.regionId === selectedCell?.regId);

  return (
    <WikiLayout>
      <h1 className="wiki-page-title">Global Habitat &amp; Biogeographic Co-Occurrence Atlas</h1>
      <div className="wiki-tagline">
        Interactive world species richness map &amp; IUCN GET Ecosystem × Biogeographic Region matrix
      </div>

      {/* Interactive World Richness Map */}
      <div className="lab-panel">
        <div className="lab-toolbar">
          <strong>Global Biogeographic Provinces ({atlas.regions.length} zones)</strong>
          <span style={{ color: '#54595d' }}>
            Circle radius reflects cataloged species richness; click any region to inspect its richest biome niche
          </span>
        </div>
        <div style={{ background: '#e6eff8' }}>
          <svg viewBox="0 0 1000 495" style={{ width: '100%', maxHeight: 380, display: 'block' }}>
            {WORLD_LANDMASS_PATHS.map((land) => (
              <path key={land.name} d={land.d} fill="#f4f3ee" stroke="#9da8b3" strokeWidth={1.3} />
            ))}
            {atlas.regions.map((reg) => {
              const coord = resolveRegionCoord(reg.regionId, reg.regionName);
              const r = Math.max(6, Math.min(20, 4 + Math.sqrt(reg.speciesCount) * 1.1));
              const isSel = selectedCell?.regId === reg.regionId;
              return (
                <g
                  key={reg.regionId}
                  transform={`translate(${coord.x}, ${coord.y})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    // Pick richest ecosystem in this region
                    const best = atlas.matrix
                      .filter((m) => m.regionId === reg.regionId)
                      .sort((a, b) => b.speciesCount - a.speciesCount)[0];
                    if (best) setSelectedCell({ ecoId: best.ecosystemId, regId: reg.regionId });
                  }}
                >
                  <title>{`${reg.regionName}: ${reg.speciesCount} species (${reg.threatenedCount} threatened, †${reg.extinctCount} extinct)`}</title>
                  <circle
                    r={r}
                    fill={isSel ? '#b32424' : '#14866d'}
                    fillOpacity={0.76}
                    stroke="#ffffff"
                    strokeWidth={isSel ? 2.5 : 1.5}
                  />
                  <text
                    y={3.5}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {reg.speciesCount}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* 13 Ecosystems x Top Regions Heatmap Matrix */}
      <h2 className="wiki-h2">IUCN Ecosystem × Biogeographic Region Co-Occurrence Matrix</h2>
      <p style={{ fontSize: '0.88rem', color: '#54595d', marginTop: 0 }}>
        Click any populated cell to inspect all extant and fossil species co-occurring in that exact{' '}
        <code>(ecosystem_id, region_id)</code> niche:
      </p>

      <div style={{ overflowX: 'auto', border: '1px solid #a2a9b1', marginBottom: 20 }}>
        <table className="matrix-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left', minWidth: 230, background: '#eaecf0' }}>
                Ecosystem \ Region
              </th>
              {atlas.regions.map((r) => {
                const coord = resolveRegionCoord(r.regionId, r.regionName);
                return (
                  <th
                    key={r.regionId}
                    title={r.regionName}
                    style={{
                      writingMode: 'vertical-rl',
                      transform: 'rotate(180deg)',
                      height: 135,
                      padding: '6px 3px',
                      background: selectedCell?.regId === r.regionId ? '#dbe8ff' : '#f8f9fa',
                    }}
                  >
                    {coord.shortLabel}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {atlas.ecosystems.map((eco) => (
              <tr key={eco.ecosystemId}>
                <td
                  style={{
                    textAlign: 'left',
                    fontWeight: 600,
                    background: selectedCell?.ecoId === eco.ecosystemId ? '#dbe8ff' : '#f8f9fa',
                  }}
                >
                  <WikiLink entityType="ecosystem" id={eco.ecosystemId}>
                    {eco.ecosystemName.length > 42 ? eco.ecosystemName.slice(0, 40) + '…' : eco.ecosystemName}
                  </WikiLink>
                </td>
                {atlas.regions.map((reg) => {
                  const cnt = cellLookup.get(`${eco.ecosystemId}:${reg.regionId}`) || 0;
                  const isSelected =
                    selectedCell?.ecoId === eco.ecosystemId && selectedCell?.regId === reg.regionId;
                  const intensity = cnt === 0 ? 0 : 0.16 + 0.78 * (cnt / maxCellCount);
                  return (
                    <td key={reg.regionId} style={{ padding: 2 }}>
                      {cnt > 0 ? (
                        <button
                          type="button"
                          className="matrix-cell-btn"
                          onClick={() => setSelectedCell({ ecoId: eco.ecosystemId, regId: reg.regionId })}
                          style={{
                            background: isSelected
                              ? '#b32424'
                              : `rgba(20, 134, 109, ${intensity.toFixed(2)})`,
                            color: isSelected || intensity > 0.52 ? '#ffffff' : '#101418',
                            outline: isSelected ? '2px solid #101418' : undefined,
                          }}
                          title={`${eco.ecosystemName} × ${reg.regionName}: ${cnt} species`}
                        >
                          {cnt}
                        </button>
                      ) : (
                        <span style={{ color: '#d8dce0' }}>·</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Selected Niche Inspector */}
      {selectedCell && (
        <div className="lab-panel" style={{ padding: 16 }}>
          <h3 className="wiki-h3" style={{ marginTop: 0 }}>
            Selected Niche:{' '}
            {activeEco && (
              <WikiLink entityType="ecosystem" id={activeEco.ecosystemId}>
                {activeEco.ecosystemName}
              </WikiLink>
            )}{' '}
            ×{' '}
            {activeReg && (
              <WikiLink entityType="region" id={activeReg.regionId}>
                {activeReg.regionName}
              </WikiLink>
            )}{' '}
            ({nicheSpecies.length} occurrences)
          </h3>

          {loadingNiche ? (
            <div style={{ color: '#54595d' }}>Loading niche species…</div>
          ) : (
            <table className="wikitable" style={{ margin: 0 }}>
              <thead>
                <tr>
                  <th>Species</th>
                  <th>Common Name</th>
                  <th>Geological Interval</th>
                  <th>Occurrence Status</th>
                  <th>Conservation / Fossil Status</th>
                </tr>
              </thead>
              <tbody>
                {nicheSpecies.map((sp, idx) => {
                  const st = getLifeStatusMeta(sp.lifeStatus);
                  return (
                    <tr key={`${sp.speciesId}-${sp.intervalId}-${idx}`}>
                      <td>
                        <WikiLink entityType="species" id={sp.speciesId} italic>
                          {st.isExtinct ? '†' : ''}
                          {sp.scientificName}
                        </WikiLink>
                      </td>
                      <td>{sp.commonName || '—'}</td>
                      <td>
                        <WikiLink entityType="interval" id={sp.intervalId}>
                          {sp.intervalName}
                        </WikiLink>
                      </td>
                      <td>{humanizeEnum(sp.occurrenceStatus)}</td>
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
          )}
        </div>
      )}
    </WikiLayout>
  );
};

// 4. Global Tree of Life Page (/explore/taxonomy)
export const TreeOfLifePage: React.FC = () => {
  return (
    <WikiLayout>
      <h1 className="wiki-page-title">Hierarchical Tree of Life (Kingdom Animalia)</h1>
      <div className="wiki-tagline">
        Acyclic taxonomic hierarchy reconciled across Catalogue of Life XR &amp; GBIF Backbone
      </div>
      <p className="wiki-lead-p">
        Expand any clade below to browse subordinate ranks down to genus and species, or click any clade name to open
        its dedicated taxonomic encyclopedia article:
      </p>
      <CladeTreeExplorer />
    </WikiLayout>
  );
};

// 5. Create New Species Article (/wiki/new)
export const CreateSpeciesPage: React.FC = () => {
  const navigate = useNavigate();
  const [lookups, setLookups] = useState<LookupsDto | null>(null);
  const [sources, setSources] = useState<ReferenceSourceDto[]>([]);

  const [scientificName, setScientificName] = useState('');
  const [genusId, setGenusId] = useState<string>('');
  const [lifeStatus, setLifeStatus] = useState('LEAST_CONCERN');
  const [commonNameEn, setCommonNameEn] = useState('');
  const [leadFact, setLeadFact] = useState('');
  const [sourceId, setSourceId] = useState<string>('1');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    wikiApi.getLookups().then(setLookups).catch(() => {});
    wikiApi.searchSources('', 50).then(setSources).catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await wikiApi.createSpecies({
        scientificName: scientificName.trim(),
        genusId: genusId ? Number(genusId) : null,
        lifeStatus,
        initialCommonNameEn: commonNameEn.trim() || undefined,
        initialLeadFact: leadFact.trim() || undefined,
        initialSourceId: sourceId ? Number(sourceId) : null,
      });
      navigate(`/wiki/species/${created.speciesId}`);
    } catch (err: any) {
      setError(err.message || 'Could not create species article.');
    }
  };

  return (
    <WikiLayout>
      <h1 className="wiki-page-title">Create New Animalia Species Article</h1>
      <div className="wiki-tagline">
        Contribute a new species entry to the NatDex 3NF relational catalog
      </div>

      {error && <div className="wiki-toast error">{error}</div>}

      <form onSubmit={handleSubmit} className="wiki-editor-card" style={{ maxWidth: 680 }}>
        <div className="wiki-field">
          <label>Scientific Binomial Name *</label>
          <input
            className="wiki-input"
            placeholder="e.g. Panthera uncia"
            value={scientificName}
            onChange={(e) => setScientificName(e.target.value)}
            required
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="wiki-field">
            <label>Genus (taxonomic_groups)</label>
            <select className="wiki-select" value={genusId} onChange={(e) => setGenusId(e.target.value)}>
              <option value="">— Select Genus —</option>
              {lookups?.genera.map((g) => (
                <option key={g.taxonId} value={g.taxonId}>
                  {g.taxonName}
                </option>
              ))}
            </select>
          </div>

          <div className="wiki-field">
            <label>IUCN / Paleobiological Life Status *</label>
            <select className="wiki-select" value={lifeStatus} onChange={(e) => setLifeStatus(e.target.value)}>
              {lookups?.lifeStatuses.map((s) => (
                <option key={s} value={s}>
                  {humanizeEnum(s)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="wiki-field">
          <label>Primary English Common Name</label>
          <input
            className="wiki-input"
            placeholder="e.g. Snow Leopard"
            value={commonNameEn}
            onChange={(e) => setCommonNameEn(e.target.value)}
          />
        </div>

        <div className="wiki-field">
          <label>Encyclopedic Lead Paragraph (stored in interesting_facts + fact_subjects)</label>
          <textarea
            className="wiki-textarea"
            rows={4}
            placeholder="Describe taxonomy, alpine or marine habitat, paleobiology, and trophic behavior…"
            value={leadFact}
            onChange={(e) => setLeadFact(e.target.value)}
          />
        </div>

        <div className="wiki-field">
          <label>Primary Reference Source Citation</label>
          <select className="wiki-select" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            <option value="">— Optional —</option>
            {sources.map((s) => (
              <option key={s.sourceId} value={s.sourceId}>
                [{s.sourceId}] {s.title.slice(0, 74)}
              </option>
            ))}
          </select>
        </div>

        <button type="submit" className="wiki-btn wiki-btn-primary">
          <Plus size={15} /> Publish Encyclopedia Article
        </button>
      </form>
    </WikiLayout>
  );
};
