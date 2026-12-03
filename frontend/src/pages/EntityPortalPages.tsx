import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { wikiApi } from '../api/client';
import { CladeTreeExplorer } from '../components/CladeTreeExplorer';
import { EcologicalNetworkGraph } from '../components/EcologicalNetworkGraph';
import { WikiLayout } from '../components/WikiLayout';
import { WikiLink } from '../components/WikiLink';
import type {
  CollectionArticleDto,
  EcosystemArticleDto,
  IntervalArticleDto,
  RegionArticleDto,
  TaxonArticleDto,
} from '../types/wiki';
import {
  PHANEROZOIC_PERIODS,
  getLifeStatusMeta,
  getRelationshipStyle,
  humanizeEnum,
  parseTemporalExtentMa,
} from '../utils/taxonomyAndTime';
import { WORLD_LANDMASS_PATHS, resolveRegionCoord } from '../utils/worldRegions';

// 1. Taxon Wiki Article (/wiki/taxon/:id)
export const TaxonArticlePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const taxonId = Number(id);
  const [data, setData] = useState<TaxonArticleDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    wikiApi
      .getTaxonArticle(taxonId)
      .then(setData)
      .finally(() => setLoading(false));
  }, [taxonId]);

  if (loading || !data) {
    return (
      <WikiLayout>
        <div style={{ padding: 36, color: '#54595d' }}>Loading taxonomic article…</div>
      </WikiLayout>
    );
  }

  const isItalic = data.taxonomicRank === 'GENUS' || data.taxonomicRank === 'SUBGENUS';

  return (
    <WikiLayout
      articleTitle={data.taxonName}
      toc={[
        { id: 'clade-tree', label: '1 Phylogenetic & taxonomic tree' },
        { id: 'subtaxa', label: '2 Immediate child clades' },
        { id: 'species-list', label: '3 Cataloged species in clade' },
        { id: 'references', label: '4 References' },
      ]}
    >
      <h1 className="wiki-page-title">
        <span style={{ fontStyle: isItalic ? 'italic' : 'normal' }}>{data.taxonName}</span>{' '}
        <span style={{ fontSize: '1.05rem', color: '#54595d' }}>
          ({humanizeEnum(data.taxonomicRank)})
        </span>
      </h1>
      <div className="wiki-tagline">From Netdex — Hierarchical Taxonomy &amp; Systematics</div>

      {/* Right Taxobox for Clade */}
      <aside className="wiki-taxobox">
        <div className="wiki-taxobox-header">
          <span style={{ fontStyle: isItalic ? 'italic' : 'normal' }}>{data.taxonName}</span>
          <div className="wiki-taxobox-sub">Rank: {humanizeEnum(data.taxonomicRank)}</div>
        </div>
        <div className="wiki-taxobox-section-bar">Scientific classification</div>
        <table className="wiki-taxobox-table">
          <tbody>
            {data.lineage.map((crumb) => (
              <tr key={crumb.taxonId}>
                <td>{humanizeEnum(crumb.taxonomicRank)}:</td>
                <td>
                  {crumb.taxonId === data.taxonId ? (
                    <strong>{crumb.taxonName}</strong>
                  ) : (
                    <WikiLink entityType="taxon" id={crumb.taxonId}>
                      {crumb.taxonName}
                    </WikiLink>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="wiki-taxobox-section-bar">Diversity metrics</div>
        <table className="wiki-taxobox-table">
          <tbody>
            <tr>
              <td>Child clades:</td>
              <td>{data.childTaxa.length} direct ranks</td>
            </tr>
            <tr>
              <td>Total species:</td>
              <td>{data.totalSubtreeSpecies.toLocaleString()} in subtree</td>
            </tr>
          </tbody>
        </table>
      </aside>

      <p className="wiki-lead-p">
        <strong>
          <span style={{ fontStyle: isItalic ? 'italic' : 'normal' }}>{data.taxonName}</span>
        </strong>{' '}
        is a taxonomic <strong>{data.taxonomicRank.toLowerCase()}</strong> within Kingdom Animalia. Within the Netdex
        reconciled backbone, this clade encompasses <strong>{data.totalSubtreeSpecies.toLocaleString()}</strong>{' '}
        documented animal species across <strong>{data.childTaxa.length}</strong> immediate subordinate taxonomic
        groups.
      </p>

      <section id="clade-tree">
        <h2 className="wiki-h2 wiki-h2-clear">Phylogenetic &amp; taxonomic neighborhood</h2>
        <CladeTreeExplorer focusTaxonId={data.taxonId} />
      </section>

      {data.childTaxa.length > 0 && (
        <section id="subtaxa">
          <h2 className="wiki-h2">Immediate child clades ({data.childTaxa.length})</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
            {data.childTaxa.map((child) => (
              <div
                key={child.taxonId}
                style={{
                  border: '1px solid #c8ccd1',
                  padding: '8px 11px',
                  background: '#f8f9fa',
                  borderRadius: 2,
                }}
              >
                <div style={{ fontSize: '0.7rem', color: '#54595d', fontWeight: 700 }}>{child.taxonomicRank}</div>
                <WikiLink
                  entityType="taxon"
                  id={child.taxonId}
                  italic={child.taxonomicRank === 'GENUS' || child.taxonomicRank === 'SUBGENUS'}
                >
                  <strong>{child.taxonName}</strong>
                </WikiLink>
                <div style={{ fontSize: '0.76rem', color: '#54595d', marginTop: 2 }}>
                  {child.subtreeSpeciesCount} species
                  {child.subtreeExtinctCount > 0 ? ` (†${child.subtreeExtinctCount} extinct)` : ''}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section id="species-list">
        <h2 className="wiki-h2">Representative species in {data.taxonName}</h2>
        <table className="wikitable">
          <thead>
            <tr>
              <th>Scientific Name</th>
              <th>Primary Common Name</th>
              <th>Status</th>
              <th>Interactions</th>
              <th>Occurrences</th>
            </tr>
          </thead>
          <tbody>
            {data.memberSpecies.map((sp) => {
              const st = getLifeStatusMeta(sp.lifeStatus);
              return (
                <tr key={sp.speciesId}>
                  <td>
                    <WikiLink entityType="species" id={sp.speciesId} italic>
                      {st.isExtinct ? '†' : ''}
                      {sp.scientificName}
                    </WikiLink>
                  </td>
                  <td>{sp.primaryCommonName || '—'}</td>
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
      </section>

      {data.references.length > 0 && (
        <section id="references">
          <h2 className="wiki-h2">References</h2>
          <ol className="wiki-references-list">
            {data.references.map((r) => (
              <li key={r.citationId}>
                <strong>{r.title}.</strong> {r.citationDetails}
              </li>
            ))}
          </ol>
        </section>
      )}
    </WikiLayout>
  );
};

// 2. Ecosystem / Biome Wiki Article (/wiki/ecosystem/:id)
export const EcosystemArticlePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const ecosystemId = Number(id);
  const navigate = useNavigate();
  const [data, setData] = useState<EcosystemArticleDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    wikiApi
      .getEcosystemArticle(ecosystemId)
      .then(setData)
      .finally(() => setLoading(false));
  }, [ecosystemId]);

  if (loading || !data) {
    return (
      <WikiLayout>
        <div style={{ padding: 36, color: '#54595d' }}>Loading ecosystem article…</div>
      </WikiLayout>
    );
  }

  return (
    <WikiLayout
      articleTitle={data.ecosystemName}
      toc={[
        { id: 'biome-web', label: '1 Biome food web & biotic network' },
        { id: 'biome-regions', label: '2 Biogeographic distribution' },
        { id: 'resident-fauna', label: '3 Resident animal guilds' },
      ]}
    >
      <h1 className="wiki-page-title">{data.ecosystemName}</h1>
      <div className="wiki-tagline">
        From Netdex — IUCN Global Ecosystem Typology (GET v2.1) &amp; Paleoenvironmental Biome
      </div>

      {data.description && <p className="wiki-lead-p">{data.description}</p>}
      {data.facts.map((f) => (
        <p key={f.factId} className="wiki-lead-p">
          {f.factText}
        </p>
      ))}

      <section id="biome-web">
        <h2 className="wiki-h2">Biome food web &amp; trophic interactions ({data.foodWeb.links.length})</h2>
        <EcologicalNetworkGraph
          graph={data.foodWeb}
          onRecenterSpecies={(sid) => navigate(`/wiki/species/${sid}`)}
        />
      </section>

      <section id="biome-regions">
        <h2 className="wiki-h2">Biogeographic provinces containing this biome ({data.regionsPresent.length})</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 10 }}>
          {data.regionsPresent.map((reg) => (
            <div
              key={reg.regionId}
              style={{
                border: '1px solid #c8ccd1',
                background: '#f8f9fa',
                padding: '8px 12px',
                borderRadius: 2,
              }}
            >
              <WikiLink entityType="region" id={reg.regionId}>
                <strong>{reg.regionName}</strong>
              </WikiLink>
              <div style={{ fontSize: '0.76rem', color: '#54595d', marginTop: 3 }}>
                {reg.speciesCount} species ({reg.threatenedCount} threatened • †{reg.extinctCount} extinct)
              </div>
            </div>
          ))}
        </div>
      </section>

      <section id="resident-fauna">
        <h2 className="wiki-h2">Resident &amp; fossil fauna ({data.residentSpecies.length})</h2>
        <table className="wikitable">
          <thead>
            <tr>
              <th>Species</th>
              <th>Common Name</th>
              <th>Status</th>
              <th>Trophic Links</th>
            </tr>
          </thead>
          <tbody>
            {data.residentSpecies.map((sp) => {
              const st = getLifeStatusMeta(sp.lifeStatus);
              return (
                <tr key={sp.speciesId}>
                  <td>
                    <WikiLink entityType="species" id={sp.speciesId} italic>
                      {st.isExtinct ? '†' : ''}
                      {sp.scientificName}
                    </WikiLink>
                  </td>
                  <td>{sp.primaryCommonName || '—'}</td>
                  <td>
                    <span className="status-badge" style={{ background: st.bg, color: st.fg }}>
                      {st.label}
                    </span>
                  </td>
                  <td>{sp.interactionCount}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </WikiLayout>
  );
};

// 3. Biogeographic Region Wiki Article (/wiki/region/:id)
export const RegionArticlePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const regionId = Number(id);
  const [data, setData] = useState<RegionArticleDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    wikiApi
      .getRegionArticle(regionId)
      .then(setData)
      .finally(() => setLoading(false));
  }, [regionId]);

  if (loading || !data) {
    return (
      <WikiLayout>
        <div style={{ padding: 36, color: '#54595d' }}>Loading biogeographic region…</div>
      </WikiLayout>
    );
  }

  const coord = resolveRegionCoord(data.regionId, data.regionName);

  return (
    <WikiLayout articleTitle={data.regionName}>
      <h1 className="wiki-page-title">{data.regionName}</h1>
      <div className="wiki-tagline">From Netdex — Global Biogeographic Realm &amp; Sedimentary Province</div>

      {/* Right Regional Locator Map Infobox */}
      <aside className="wiki-taxobox">
        <div className="wiki-taxobox-header">
          {coord.shortLabel}
          <div className="wiki-taxobox-sub">Realm: {coord.realm}</div>
        </div>
        <div style={{ background: '#e6eff8', marginTop: 4 }}>
          <svg viewBox="0 0 1000 495" style={{ width: '100%', display: 'block' }}>
            {WORLD_LANDMASS_PATHS.map((land) => (
              <path key={land.name} d={land.d} fill="#f4f3ee" stroke="#9da8b3" strokeWidth={1.6} />
            ))}
            <circle cx={coord.x} cy={coord.y} r={34} fill="rgba(179,36,36,0.2)" stroke="#b32424" strokeWidth={2} />
            <circle cx={coord.x} cy={coord.y} r={9} fill="#b32424" stroke="#fff" strokeWidth={2} />
          </svg>
        </div>
        <table className="wiki-taxobox-table">
          <tbody>
            <tr>
              <td>Ecosystems:</td>
              <td>{data.ecosystemsPresent.length} biomes</td>
            </tr>
            <tr>
              <td>Occurrences:</td>
              <td>{data.occurrences.length} records</td>
            </tr>
          </tbody>
        </table>
      </aside>

      <p className="wiki-lead-p">
        <strong>{data.regionName}</strong> is a biogeographic distribution zone and paleontological province in Netdex,
        encompassing <strong>{data.ecosystemsPresent.length}</strong> distinct ecosystems and{' '}
        <strong>{data.occurrences.length}</strong> documented species-habitat occurrences.
      </p>

      <h2 className="wiki-h2">Represented ecosystems &amp; biomes</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        {data.ecosystemsPresent.map((eco) => (
          <span
            key={eco.ecosystemId}
            style={{
              border: '1px solid #c8ccd1',
              background: '#f8f9fa',
              padding: '5px 10px',
              fontSize: '0.84rem',
            }}
          >
            <WikiLink entityType="ecosystem" id={eco.ecosystemId}>
              <strong>{eco.ecosystemName}</strong>
            </WikiLink>{' '}
            <span style={{ color: '#54595d' }}>({eco.speciesCount} spp.)</span>
          </span>
        ))}
      </div>

      <h2 className="wiki-h2 wiki-h2-clear">Faunal occurrences in {data.regionName}</h2>
      <table className="wikitable">
        <thead>
          <tr>
            <th>Species</th>
            <th>Common Name</th>
            <th>Ecosystem</th>
            <th>Geological Interval</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {data.occurrences.map((occ, idx) => {
            const st = getLifeStatusMeta(occ.lifeStatus);
            return (
              <tr key={`${occ.speciesId}-${occ.ecosystemId}-${occ.intervalId}-${idx}`}>
                <td>
                  <WikiLink entityType="species" id={occ.speciesId} italic>
                    {st.isExtinct ? '†' : ''}
                    {occ.scientificName}
                  </WikiLink>
                </td>
                <td>{occ.commonName || '—'}</td>
                <td>
                  <WikiLink entityType="ecosystem" id={occ.ecosystemId}>
                    {occ.ecosystemName}
                  </WikiLink>
                </td>
                <td>
                  <WikiLink entityType="interval" id={occ.intervalId}>
                    {occ.intervalName}
                  </WikiLink>
                </td>
                <td>{humanizeEnum(occ.occurrenceStatus)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </WikiLayout>
  );
};

// 4. Geological Time Interval Wiki Article (/wiki/interval/:id)
export const IntervalArticlePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const intervalId = Number(id);
  const [data, setData] = useState<IntervalArticleDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    wikiApi
      .getIntervalArticle(intervalId)
      .then(setData)
      .finally(() => setLoading(false));
  }, [intervalId]);

  if (loading || !data) {
    return (
      <WikiLayout>
        <div style={{ padding: 36, color: '#54595d' }}>Loading chronostratigraphic interval…</div>
      </WikiLayout>
    );
  }

  const parsed = parseTemporalExtentMa(data.temporalExtent);

  return (
    <WikiLayout articleTitle={data.intervalName}>
      <h1 className="wiki-page-title">{data.intervalName}</h1>
      <div className="wiki-tagline">
        From Netdex — Chronostratigraphic Epoch / Stage ({data.temporalExtent})
      </div>

      {/* Phanerozoic Strip Banner */}
      <div className="lab-panel" style={{ padding: '10px 14px' }}>
        <div style={{ fontSize: '0.82rem', marginBottom: 6 }}>
          <strong>Temporal Extent:</strong> {data.temporalExtent}
        </div>
        <div className="geo-strip" style={{ fontSize: '0.75rem' }}>
          {PHANEROZOIC_PERIODS.map((p) => {
            const overlaps =
              parsed && parsed.startMa >= p.endMa && parsed.endMa <= p.startMa;
            return (
              <div
                key={p.symbol}
                className="geo-strip-cell"
                style={{
                  background: p.color,
                  outline: overlaps ? '3px solid #b32424' : undefined,
                  zIndex: overlaps ? 2 : 1,
                }}
                title={`${p.name} (${p.startMa}–${p.endMa} Ma)`}
              >
                {p.symbol}
              </div>
            );
          })}
        </div>
      </div>

      <h2 className="wiki-h2">Active ecosystems &amp; paleoenvironments ({data.activeEcosystems.length})</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {data.activeEcosystems.map((eco) => (
          <span
            key={eco.ecosystemId}
            style={{
              border: '1px solid #c8ccd1',
              background: '#f8f9fa',
              padding: '5px 10px',
              fontSize: '0.84rem',
            }}
          >
            <WikiLink entityType="ecosystem" id={eco.ecosystemId}>
              <strong>{eco.ecosystemName}</strong>
            </WikiLink>{' '}
            ({eco.speciesCount} spp.)
          </span>
        ))}
      </div>

      {data.interactions.length > 0 && (
        <>
          <h2 className="wiki-h2">Coeval ecological interactions ({data.interactions.length})</h2>
          <table className="wikitable">
            <thead>
              <tr>
                <th>Source Species</th>
                <th>Interaction</th>
                <th>Target Species</th>
                <th>Evidence</th>
                <th>Biome</th>
              </tr>
            </thead>
            <tbody>
              {data.interactions.map((ie) => {
                const relSt = getRelationshipStyle(ie.relationshipType);
                return (
                  <tr key={ie.interactionId}>
                    <td>
                      <WikiLink entityType="species" id={ie.sourceSpeciesId} italic>
                        {ie.sourceScientificName}
                      </WikiLink>
                    </td>
                    <td>
                      <span className="rel-pill" style={{ background: relSt.bg, color: relSt.color }}>
                        {humanizeEnum(ie.relationshipType)}
                      </span>
                    </td>
                    <td>
                      <WikiLink entityType="species" id={ie.targetSpeciesId} italic>
                        {ie.targetScientificName}
                      </WikiLink>
                    </td>
                    <td>{humanizeEnum(ie.evidenceStatus)}</td>
                    <td>
                      {ie.ecosystemId && ie.ecosystemName ? (
                        <WikiLink entityType="ecosystem" id={ie.ecosystemId}>
                          {ie.ecosystemName}
                        </WikiLink>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      <h2 className="wiki-h2">Documented fauna during {data.intervalName} ({data.occurrences.length})</h2>
      <table className="wikitable">
        <thead>
          <tr>
            <th>Species</th>
            <th>Common Name</th>
            <th>Region / Formation Basin</th>
            <th>Ecosystem</th>
            <th>Life Status</th>
          </tr>
        </thead>
        <tbody>
          {data.occurrences.map((occ, i) => {
            const st = getLifeStatusMeta(occ.lifeStatus);
            return (
              <tr key={`${occ.speciesId}-${occ.regionId}-${i}`}>
                <td>
                  <WikiLink entityType="species" id={occ.speciesId} italic>
                    {st.isExtinct ? '†' : ''}
                    {occ.scientificName}
                  </WikiLink>
                </td>
                <td>{occ.commonName || '—'}</td>
                <td>
                  <WikiLink entityType="region" id={occ.regionId}>
                    {occ.regionName}
                  </WikiLink>
                </td>
                <td>
                  <WikiLink entityType="ecosystem" id={occ.ecosystemId}>
                    {occ.ecosystemName}
                  </WikiLink>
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
    </WikiLayout>
  );
};

// 5. Thematic Collection Portal (/wiki/collection/:id)
export const CollectionArticlePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const collectionId = Number(id);
  const navigate = useNavigate();
  const [data, setData] = useState<CollectionArticleDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    wikiApi
      .getCollectionArticle(collectionId)
      .then(setData)
      .finally(() => setLoading(false));
  }, [collectionId]);

  if (loading || !data) {
    return (
      <WikiLayout>
        <div style={{ padding: 36, color: '#54595d' }}>Loading thematic portal…</div>
      </WikiLayout>
    );
  }

  return (
    <WikiLayout articleTitle={`Portal: ${data.title}`}>
      <h1 className="wiki-page-title">Portal: {data.title}</h1>
      <div className="wiki-tagline">From Netdex — Curated Thematic Biodiversity Collection</div>

      {data.description && <p className="wiki-lead-p">{data.description}</p>}

      {data.internalNetwork.links.length > 0 && (
        <>
          <h2 className="wiki-h2">Trophic network involving collection members</h2>
          <EcologicalNetworkGraph
            graph={data.internalNetwork}
            onRecenterSpecies={(sid) => navigate(`/wiki/species/${sid}`)}
          />
        </>
      )}

      <h2 className="wiki-h2">Cataloged species in this portal ({data.species.length})</h2>
      <table className="wikitable">
        <thead>
          <tr>
            <th>Scientific Name</th>
            <th>Common Name</th>
            <th>Genus / Parent Clade</th>
            <th>Status</th>
            <th>Interactions</th>
          </tr>
        </thead>
        <tbody>
          {data.species.map((sp) => {
            const st = getLifeStatusMeta(sp.lifeStatus);
            return (
              <tr key={sp.speciesId}>
                <td>
                  <WikiLink entityType="species" id={sp.speciesId} italic>
                    {st.isExtinct ? '†' : ''}
                    {sp.scientificName}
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
                <td>{sp.interactionCount}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </WikiLayout>
  );
};
