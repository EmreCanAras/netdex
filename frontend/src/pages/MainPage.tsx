import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, GitBranch, Network, RefreshCw } from 'lucide-react';
import { wikiApi } from '../api/client';
import { WikiLayout } from '../components/WikiLayout';
import { WikiLink } from '../components/WikiLink';
import type { DailyFactSelectionView, MainPageDto } from '../types/wiki';
import { getLifeStatusMeta } from '../utils/taxonomyAndTime';

export const MainPage: React.FC = () => {
  const [data, setData] = useState<MainPageDto | null>(null);
  const [dailyFacts, setDailyFacts] = useState<DailyFactSelectionView | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    wikiApi
      .getHome()
      .then((res) => {
        setData(res);
        setDailyFacts(res.dailyFacts);
        setSelectedDate(res.dailyFacts.publicationDate || '');
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || 'Unable to connect to NatDex backend.');
        setLoading(false);
      });
  }, []);

  const handleShuffleFeatured = async () => {
    try {
      const { speciesId } = await wikiApi.getRandomSpeciesId();
      const refreshed = await wikiApi.getHome({ featuredSpeciesId: speciesId, date: selectedDate || undefined });
      setData(refreshed);
    } catch {
      // ignore
    }
  };

  const handleDateChange = async (dateVal: string) => {
    setSelectedDate(dateVal);
    try {
      const df = await wikiApi.getDailyFacts(dateVal);
      setDailyFacts(df);
    } catch {
      // ignore
    }
  };

  return (
    <WikiLayout>
      {loading ? (
        <div style={{ padding: 36, color: '#4b5c6e' }}>Loading NatDex Main Page…</div>
      ) : error || !data ? (
        <div className="wiki-toast error">
          <strong>Database Connection Notice:</strong> {error}
          <div style={{ marginTop: 6, fontSize: '0.82rem' }}>
            Ensure PostgreSQL is running on <code>localhost:5432/netdex</code> (via Docker Compose or{' '}
            <code>netdex/scripts/04_load_postgres.sh</code>), or run the backend with{' '}
            <code>--spring.profiles.active=standalone</code>.
          </div>
        </div>
      ) : (
        <>
          {/* Kalos Pokédex Top-Screen Hero Banner */}
          <div className="dex-hero-screen">
            <div className="dex-hero-top dex-bokeh-bg">
              <div className="dex-hero-title-group">
                <h1 className="dex-hud-title">NATDEX ENCYCLOPEDIA</h1>
                <div className="dex-hud-subtitle">
                  Kingdom Animalia • Deep-Time Paleobiology • Ecological Food Webs
                </div>
              </div>

              <div className="dex-hud-counters" aria-label="Catalog telemetry">
                <div className="dex-hud-stat">
                  <span className="dex-hud-stat-label">Cataloged</span>
                  <span className="dex-hud-stat-val">{data.stats.speciesCount.toLocaleString()}</span>
                </div>
                <div className="dex-hud-stat">
                  <span className="dex-hud-stat-label">Extant</span>
                  <span className="dex-hud-stat-val">{data.stats.extantOrAssessedCount.toLocaleString()}</span>
                </div>
                <div className="dex-hud-stat">
                  <span className="dex-hud-stat-label">Fossil</span>
                  <span className="dex-hud-stat-val">†{data.stats.extinctCount.toLocaleString()}</span>
                </div>
                <div className="dex-hud-stat">
                  <span className="dex-hud-stat-label">Links</span>
                  <span className="dex-hud-stat-val">{data.stats.interactionCount.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="dex-hero-arch dex-silver-bar">
              <div>
                Welcome to <strong><Link to="/wiki/species">NatDex</Link></strong> — the relational biodiversity &amp;
                paleobiology encyclopedia that anyone can explore and curate.{' '}
                <span style={{ color: '#4b5c6e', fontSize: '0.84rem' }}>
                  ({data.stats.taxonCount.toLocaleString()} clades •{' '}
                  {data.stats.occurrenceCount.toLocaleString()} habitat occurrences •{' '}
                  {data.stats.citationCount.toLocaleString()} citations)
                </span>
              </div>
              <Link to="/wiki/species" className="wiki-btn wiki-btn-primary wiki-btn-sm">
                Browse Full Dex →
              </Link>
            </div>
          </div>

          {/* Interactive Relational Studios Quick Bar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 12,
              marginBottom: 18,
            }}
          >
            <Link to="/explore/network" className="dex-studio-card">
              <Network size={22} color="#c62828" />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0062b8' }}>
                  Interactive Food Web Studio
                </div>
                <div style={{ fontSize: '0.77rem', color: '#4b5c6e' }}>
                  Explore multi-hop predation, scavenging &amp; symbiosis networks
                </div>
              </div>
            </Link>

            <Link to="/explore/habitats" className="dex-studio-card">
              <Compass size={22} color="#0f7f67" />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0062b8' }}>
                  Habitat &amp; Biogeographic Atlas
                </div>
                <div style={{ fontSize: '0.77rem', color: '#4b5c6e' }}>
                  World distribution map + 13 IUCN biomes × 28 regions matrix
                </div>
              </div>
            </Link>

            <Link to="/explore/taxonomy" className="dex-studio-card">
              <GitBranch size={22} color="#59449e" />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0062b8' }}>
                  Hierarchical Tree of Life
                </div>
                <div style={{ fontSize: '0.77rem', color: '#4b5c6e' }}>
                  Navigate 1,168 clades from Eukaryota &amp; Animalia to Genus
                </div>
              </div>
            </Link>
          </div>

          {/* Two-Column Wikipedia Main Page: Featured Species + Did You Know */}
          <div className="mp-grid">
            {/* Left: Featured Species */}
            <section className="mp-box mp-box-green">
              <h2 className="mp-box-header">
                <span>From today’s featured species</span>
                <button type="button" className="wiki-btn wiki-btn-sm" onClick={handleShuffleFeatured}>
                  <RefreshCw size={12} /> Shuffle
                </button>
              </h2>

              {data.featuredSpecies && (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 10,
                      marginBottom: 8,
                    }}
                  >
                    <div>
                      <WikiLink
                        entityType="species"
                        id={data.featuredSpecies.speciesId}
                        italic
                        className="featured-title"
                      >
                        <strong style={{ fontSize: '1.15rem' }}>{data.featuredSpecies.scientificName}</strong>
                      </WikiLink>
                      {data.featuredSpecies.primaryCommonName && (
                        <span style={{ color: '#54595d', marginLeft: 8 }}>
                          ({data.featuredSpecies.primaryCommonName})
                        </span>
                      )}
                      <div style={{ fontSize: '0.78rem', color: '#54595d', marginTop: 2 }}>
                        {data.featuredSpecies.parentTaxonName && (
                          <span>{data.featuredSpecies.parentTaxonName} › </span>
                        )}
                        {data.featuredSpecies.genusId && data.featuredSpecies.genusName && (
                          <WikiLink entityType="taxon" id={data.featuredSpecies.genusId} italic>
                            {data.featuredSpecies.genusName}
                          </WikiLink>
                        )}
                      </div>
                    </div>
                    <span
                      className="status-badge"
                      style={{
                        background: getLifeStatusMeta(data.featuredSpecies.lifeStatus).bg,
                        color: getLifeStatusMeta(data.featuredSpecies.lifeStatus).fg,
                      }}
                    >
                      {getLifeStatusMeta(data.featuredSpecies.lifeStatus).label}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', margin: '10px 0 12px' }}>
                    {data.featuredSpecies.primaryThumbUrl && (
                      <img
                        src={data.featuredSpecies.primaryThumbUrl}
                        alt={data.featuredSpecies.scientificName}
                        className="featured-species-thumb"
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    )}
                    <p style={{ margin: 0, fontSize: '0.92rem' }}>{data.featuredSpecies.snippet}</p>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.82rem',
                      paddingTop: 8,
                      borderTop: '1px solid #cce5d8',
                    }}
                  >
                    <span style={{ color: '#3a3f45' }}>
                      <strong>{data.featuredSpecies.interactionCount}</strong> biotic interactions •{' '}
                      <strong>{data.featuredSpecies.occurrenceCount}</strong> habitat occurrences
                    </span>
                    <WikiLink entityType="species" id={data.featuredSpecies.speciesId}>
                      <strong>Read full article →</strong>
                    </WikiLink>
                  </div>

                  {/* Spotlight Mini Strip */}
                  <div style={{ marginTop: 16, paddingTop: 10, borderTop: '1px solid #cce5d8' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: 6 }}>
                      Recently notable extant &amp; prehistoric articles:
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: '0.83rem' }}>
                      {data.spotlightSpecies.map((sp) => {
                        const st = getLifeStatusMeta(sp.lifeStatus);
                        return (
                          <span key={sp.speciesId}>
                            <WikiLink entityType="species" id={sp.speciesId} italic>
                              {st.isExtinct ? '†' : ''}
                              {sp.scientificName}
                            </WikiLink>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Right: Did You Know... (Daily Fact Selections) */}
            <section className="mp-box mp-box-blue">
              <h2 className="mp-box-header">
                <span>Did you know…</span>
                {dailyFacts && dailyFacts.availableDates.length > 0 && (
                  <select
                    className="wiki-select"
                    style={{ width: 'auto', padding: '2px 6px', fontSize: '0.76rem' }}
                    value={selectedDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    aria-label="Select daily fact edition date"
                  >
                    {dailyFacts.availableDates.map((d) => (
                      <option key={d} value={d}>
                        Edition: {d}
                      </option>
                    ))}
                  </select>
                )}
              </h2>

              {dailyFacts && dailyFacts.items.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.89rem' }}>
                  {dailyFacts.items.map((item) => {
                    const targetType =
                      item.subjectType === 'ECOSYSTEM'
                        ? 'ecosystem'
                        : item.subjectType === 'SPECIES' || item.subjectType === 'INTERACTION'
                        ? 'species'
                        : null;
                    return (
                      <li key={item.factId} style={{ marginBottom: 10 }}>
                        …that{' '}
                        {targetType && item.subjectId && item.subjectTitle ? (
                          <>
                            regarding{' '}
                            <WikiLink
                              entityType={targetType}
                              id={item.subjectId}
                              italic={item.subjectType === 'SPECIES'}
                            >
                              <strong>{item.subjectTitle}</strong>
                            </WikiLink>
                            :{' '}
                          </>
                        ) : null}
                        <span>{item.factText}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div style={{ color: '#54595d', fontSize: '0.86rem' }}>
                  No daily facts scheduled for this edition date.
                </div>
              )}
            </section>
          </div>

          {/* Kalos Bottom-Screen Spotlight Dex Grid */}
          {data.spotlightSpecies.length > 0 && (
            <section className="dex-grid-screen" aria-label="Spotlight NatDex entries">
              <div className="dex-grid-hud-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: '#e5f56d' }}>FEATURED DEX ENTRIES</span>
                  <span style={{ opacity: 0.72, fontSize: '0.74rem' }}>EXTANT &amp; PREHISTORIC SPOTLIGHT</span>
                </div>
                <Link to="/wiki/species" style={{ color: '#e5f56d', fontSize: '0.76rem' }}>
                  OPEN FULL INDEX ({data.stats.speciesCount}) →
                </Link>
              </div>
              <div className="dex-grid-body">
                <div className="dex-tile-grid">
                  {data.spotlightSpecies.map((sp) => {
                    const st = getLifeStatusMeta(sp.lifeStatus);
                    return (
                      <Link
                        key={sp.speciesId}
                        to={`/wiki/species/${sp.speciesId}`}
                        className="dex-tile"
                      >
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
                            style={{ background: st.bg, color: st.fg, fontSize: '0.65rem', padding: '1px 7px' }}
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
            </section>
          )}

          {/* Thematic Portals & IUCN Ecosystems */}
          <div className="mp-grid">
            <section className="mp-box mp-box-purple">
              <h2 className="mp-box-header">
                <span>Thematic Portals &amp; Curated Collections</span>
                <span style={{ fontSize: '0.76rem', fontWeight: 400 }}>
                  {data.collections.length} portals
                </span>
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {data.collections.map((coll) => (
                  <div
                    key={coll.collectionId}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2d8f0',
                      padding: '8px 10px',
                      borderRadius: 2,
                    }}
                  >
                    <Link
                      to={`/wiki/collection/${coll.collectionId}`}
                      style={{ fontWeight: 700, fontSize: '0.86rem' }}
                    >
                      {coll.title}
                    </Link>
                    <div style={{ fontSize: '0.75rem', color: '#54595d', marginTop: 2 }}>
                      {coll.speciesCount} cataloged species
                    </div>
                    {coll.description && (
                      <div
                        style={{
                          fontSize: '0.76rem',
                          color: '#3a3f45',
                          marginTop: 4,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {coll.description}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="mp-box mp-box-amber">
              <h2 className="mp-box-header">
                <span>IUCN Global Ecosystem Typology (GET v2.1) &amp; Paleo-Biomes</span>
                <Link to="/explore/habitats" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                  Open Atlas →
                </Link>
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 330, overflowY: 'auto' }}>
                {data.ecosystems.map((eco) => (
                  <div
                    key={eco.ecosystemId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: '6px 9px',
                      background: '#ffffff',
                      border: '1px solid #ede2cc',
                      fontSize: '0.83rem',
                    }}
                  >
                    <WikiLink entityType="ecosystem" id={eco.ecosystemId}>
                      <strong>{eco.ecosystemName}</strong>
                    </WikiLink>
                    <span style={{ fontSize: '0.74rem', color: '#54595d', whiteSpace: 'nowrap' }}>
                      {eco.speciesCount} spp. • {eco.interactionCount} links
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </WikiLayout>
  );
};
