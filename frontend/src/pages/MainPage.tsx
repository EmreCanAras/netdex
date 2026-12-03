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
        setError(err.message || 'Unable to connect to Netdex backend.');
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
        <div style={{ padding: 36, color: '#54595d' }}>Loading Netdex Main Page…</div>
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
          {/* Wikipedia Welcome Banner */}
          <div className="mp-banner">
            <div>
              <h1
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: '1.65rem',
                  fontWeight: 400,
                  margin: '0 0 4px 0',
                }}
              >
                Welcome to <Link to="/wiki/species">Netdex</Link>,
              </h1>
              <div style={{ color: '#54595d', fontSize: '0.88rem' }}>
                the relational biodiversity, deep-time paleobiology &amp; ecological network encyclopedia that anyone
                can explore and curate.
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: '0.84rem', color: '#202122' }}>
              <div>
                <strong>{data.stats.speciesCount.toLocaleString()}</strong>{' '}
                <Link to="/wiki/species">animal species</Link> ({data.stats.extantOrAssessedCount} extant • †
                {data.stats.extinctCount} fossil)
              </div>
              <div>
                <strong>{data.stats.interactionCount.toLocaleString()}</strong>{' '}
                <Link to="/explore/network">biotic interactions</Link> •{' '}
                <strong>{data.stats.occurrenceCount.toLocaleString()}</strong>{' '}
                <Link to="/explore/habitats">habitat occurrences</Link>
              </div>
              <div style={{ color: '#54595d', fontSize: '0.78rem' }}>
                {data.stats.taxonCount.toLocaleString()} clades • {data.stats.citationCount.toLocaleString()} literature
                citations across {data.stats.referenceSourceCount.toLocaleString()} sources
              </div>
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
            <Link
              to="/explore/network"
              style={{
                border: '1px solid #c8ccd1',
                background: '#f8fafd',
                padding: '11px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                textDecoration: 'none',
                color: '#202122',
              }}
            >
              <Network size={22} color="#b32424" />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#3366cc' }}>
                  Interactive Food Web Studio
                </div>
                <div style={{ fontSize: '0.77rem', color: '#54595d' }}>
                  Explore multi-hop predation, scavenging &amp; symbiosis networks
                </div>
              </div>
            </Link>

            <Link
              to="/explore/habitats"
              style={{
                border: '1px solid #c8ccd1',
                background: '#f8fafd',
                padding: '11px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                textDecoration: 'none',
                color: '#202122',
              }}
            >
              <Compass size={22} color="#14866d" />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#3366cc' }}>
                  Habitat &amp; Biogeographic Atlas
                </div>
                <div style={{ fontSize: '0.77rem', color: '#54595d' }}>
                  World distribution map + 13 IUCN biomes × 28 regions matrix
                </div>
              </div>
            </Link>

            <Link
              to="/explore/taxonomy"
              style={{
                border: '1px solid #c8ccd1',
                background: '#f8fafd',
                padding: '11px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                textDecoration: 'none',
                color: '#202122',
              }}
            >
              <GitBranch size={22} color="#6b3fa0" />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#3366cc' }}>
                  Hierarchical Tree of Life
                </div>
                <div style={{ fontSize: '0.77rem', color: '#54595d' }}>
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

                  <p style={{ margin: '10px 0 12px', fontSize: '0.92rem' }}>{data.featuredSpecies.snippet}</p>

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
