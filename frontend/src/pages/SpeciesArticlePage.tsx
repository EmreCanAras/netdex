import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BookOpen, Edit3, Network as NetworkIcon } from 'lucide-react';
import { wikiApi } from '../api/client';
import { BiogeographicExplorer } from '../components/BiogeographicExplorer';
import { CitationRefBadges } from '../components/CitationRefBadge';
import { CladeTreeExplorer } from '../components/CladeTreeExplorer';
import { EcologicalNetworkGraph } from '../components/EcologicalNetworkGraph';
import {
  ARTICLE_SECTION_LABELS,
  ArticleSectionKey,
  SpeciesRadialMenu,
} from '../components/SpeciesRadialMenu';
import { Taxobox } from '../components/Taxobox';
import { TocItem, WikiLayout } from '../components/WikiLayout';
import { AutoLinkedText, WikiLink } from '../components/WikiLink';
import { WikiSpeciesEditor } from '../components/WikiSpeciesEditor';
import type { NetworkGraphDto, SpeciesArticleDto } from '../types/wiki';
import {
  getLanguageLabel,
  getLifeStatusMeta,
  getRelationshipStyle,
  humanizeEnum,
} from '../utils/taxonomyAndTime';

export const SpeciesArticlePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const speciesId = Number(id);
  const navigate = useNavigate();

  const [article, setArticle] = useState<SpeciesArticleDto | null>(null);
  const [network, setNetwork] = useState<NetworkGraphDto | null>(null);
  const [hops, setHops] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<'read' | 'lab' | 'edit'>('read');
  const [activeSection, setActiveSection] = useState<ArticleSectionKey>('overview');
  const [radialOpen, setRadialOpen] = useState(false);
  const [highlightedCite, setHighlightedCite] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadArticle = useCallback(async () => {
    if (!speciesId) return;
    setLoading(true);
    setError(null);
    try {
      const [art, net] = await Promise.all([
        wikiApi.getSpeciesArticle(speciesId),
        wikiApi.getSpeciesNetwork(speciesId, { hops }),
      ]);
      setArticle(art);
      setNetwork(net);
    } catch (err: any) {
      setError(err.message || 'Failed to load species article.');
    } finally {
      setLoading(false);
    }
  }, [speciesId, hops]);

  useEffect(() => {
    setActiveTab('read');
    setActiveSection('overview');
    setRadialOpen(false);
    setHops(1);
  }, [speciesId]);

  useEffect(() => {
    loadArticle();
  }, [loadArticle]);

  const handleHopsChange = async (newHops: number) => {
    setHops(newHops);
    try {
      const net = await wikiApi.getSpeciesNetwork(speciesId, { hops: newHops });
      setNetwork(net);
    } catch {
      // ignore
    }
  };

  const handleHighlightCite = (num: number) => {
    if (activeSection !== 'references' && activeSection !== 'all') {
      setActiveSection('references');
    }
    setHighlightedCite(num);
    window.setTimeout(() => {
      document.getElementById(`cite_note-${num}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    window.setTimeout(() => setHighlightedCite(null), 2600);
  };

  const tocIdToSection = (tocId: string): ArticleSectionKey => {
    if (tocId === 'vernacular') return 'vernacular';
    if (tocId === 'habitat-biogeography') return 'habitat';
    if (tocId === 'ecological-network' || tocId === 'trophic-tables') return 'network';
    if (tocId === 'taxonomy-clade') return 'taxonomy';
    if (tocId === 'references') return 'references';
    return 'overview';
  };

  const sectionToTocId: Record<ArticleSectionKey, string> = {
    overview: 'overview',
    vernacular: 'vernacular',
    habitat: 'habitat-biogeography',
    network: 'ecological-network',
    taxonomy: 'taxonomy-clade',
    references: 'references',
    all: 'overview',
  };

  const toc: TocItem[] = useMemo(() => {
    if (!article || activeTab !== 'read') return [];
    return [
      { id: 'overview', label: '1 Overview & natural history' },
      { id: 'vernacular', label: '2 Vernacular names' },
      { id: 'habitat-biogeography', label: '3 Habitat, biogeography & epochs' },
      { id: 'ecological-network', label: '4 Ecological interactions & food web' },
      { id: 'trophic-tables', label: '4.1 Documented biotic links', indent: true },
      { id: 'taxonomy-clade', label: '5 Taxonomic clade & siblings' },
      { id: 'references', label: '6 References & citations' },
    ];
  }, [article, activeTab]);

  if (loading && !article) {
    return (
      <WikiLayout>
        <div style={{ padding: 36, color: '#54595d' }}>Loading encyclopedia article…</div>
      </WikiLayout>
    );
  }

  if (error || !article) {
    return (
      <WikiLayout>
        <div className="wiki-toast error">{error || 'Species article not found.'}</div>
        <Link to="/wiki/species" className="wiki-btn">
          ← Back to Species Index
        </Link>
      </WikiLayout>
    );
  }

  const statusMeta = getLifeStatusMeta(article.lifeStatus);
  const outgoingInteractions = article.interactions.filter((i) => i.direction === 'OUTGOING');
  const incomingInteractions = article.interactions.filter((i) => i.direction === 'INCOMING');
  const publishedFacts = article.facts.filter((f) => f.publicationStatus === 'PUBLISHED');

  const familyCrumb = article.lineage.find((c) => c.taxonomicRank === 'FAMILY');
  const orderCrumb = article.lineage.find((c) => c.taxonomicRank === 'ORDER');
  const classCrumb = article.lineage.find((c) => c.taxonomicRank === 'CLASS');

  return (
    <WikiLayout
      toc={toc}
      articleTitle={article.scientificName}
      activeTocId={sectionToTocId[activeSection]}
      onSelectToc={(tocId) => setActiveSection(tocIdToSection(tocId))}
      lockViewport={activeTab === 'read'}
    >
      {/* Top Wikipedia Vector Action Tabs */}
      <div className="wiki-tabs-bar">
        <div className="wiki-tab-group">
          <button
            type="button"
            className={`wiki-tab ${activeTab === 'read' ? 'active' : ''}`}
            onClick={() => setActiveTab('read')}
          >
            <BookOpen size={14} /> Article
          </button>
          <button
            type="button"
            className={`wiki-tab ${activeTab === 'lab' ? 'active' : ''}`}
            onClick={() => setActiveTab('lab')}
          >
            <NetworkIcon size={14} /> Interactive Ecology Lab
          </button>
        </div>

        <div className="wiki-tab-group">
          <button
            type="button"
            className={`wiki-tab ${activeTab === 'read' ? 'active' : ''}`}
            onClick={() => setActiveTab('read')}
          >
            Read
          </button>
          <button
            type="button"
            className={`wiki-tab ${activeTab === 'edit' ? 'active' : ''}`}
            onClick={() => setActiveTab('edit')}
          >
            <Edit3 size={14} /> Edit &amp; Contribute
          </button>
          {activeTab === 'read' && (
            <button
              type="button"
              className={`wiki-tab ${activeSection === 'references' ? 'active' : ''}`}
              onClick={() => setActiveSection('references')}
            >
              References ({article.references.length})
            </button>
          )}
        </div>
      </div>

      {/* Encyclopedia Article Title */}
      <h1 className="wiki-page-title">
        {statusMeta.isExtinct && <span title="Extinct taxon">†</span>}
        <i>{article.scientificName}</i>
        {article.primaryCommonName &&
          article.primaryCommonName.toLowerCase() !== article.scientificName.toLowerCase() && (
            <span style={{ fontSize: '1.22rem', color: '#54595d', fontWeight: 400, marginLeft: 10 }}>
              ({article.primaryCommonName})
            </span>
          )}
      </h1>
      <div className="wiki-tagline">
        From NatDex, the relational biodiversity &amp; paleobiology encyclopedia • NatDex No.
        {String(article.speciesId).padStart(3, '0')}
      </div>

      {/* Mode 1: Edit & Contribute Tab */}
      {activeTab === 'edit' && (
        <WikiSpeciesEditor
          article={article}
          onRefresh={async () => {
            await loadArticle();
          }}
        />
      )}

      {/* Mode 2: Full-Width Interactive Ecology Lab Tab */}
      {activeTab === 'lab' && (
        <div>
          <div className="wiki-hatnote">
            Interactive relational laboratory for <i>{article.scientificName}</i> — explore multi-hop trophic cascades,
            biogeographic co-occurrences, and taxonomic clades side by side.
          </div>

          <h2 className="wiki-h2 wiki-h2-clear">Trophic Food Web &amp; Multi-Hop Network</h2>
          {network && (
            <EcologicalNetworkGraph
              graph={network}
              hops={hops}
              onHopsChange={handleHopsChange}
              onRecenterSpecies={(sid) => navigate(`/wiki/species/${sid}`)}
              height={520}
            />
          )}

          <h2 className="wiki-h2 wiki-h2-clear">Global Biogeography, Biomes &amp; Sympatric Fauna</h2>
          <BiogeographicExplorer
            speciesId={article.speciesId}
            scientificName={article.scientificName}
            isExtinct={statusMeta.isExtinct}
            occurrences={article.occurrences}
            references={article.references}
            onHighlightCite={handleHighlightCite}
          />

          <h2 className="wiki-h2 wiki-h2-clear">Taxonomic Clade &amp; Congeneric Lineage</h2>
          <CladeTreeExplorer
            focusTaxonId={article.genusId}
            highlightSpeciesId={article.speciesId}
            genusSiblings={article.genusSiblings}
          />
        </div>
      )}

      {/* Mode 3: Classic Wikipedia Encyclopedia Article (with Inline Interactive Modules!) */}
      {activeTab === 'read' && (
        <div className="species-console-wrapper">
          {article.collections.length > 0 && (
            <div className="wiki-hatnote">
              Featured in thematic {article.collections.length === 1 ? 'portal' : 'portals'}:{' '}
              {article.collections.map((c, idx) => (
                <React.Fragment key={c.collectionId}>
                  {idx > 0 && ' • '}
                  <Link to={`/wiki/collection/${c.collectionId}`}>{c.title}</Link>
                </React.Fragment>
              ))}
              .
            </div>
          )}

          {/* Two-Column Split Console: Always-Visible Specimen Card (Left) + Active View Pane (Right) */}
          <div className="species-console-split">
            <div className="species-console-left">
              <Taxobox article={article} />
            </div>

            <div className="species-console-right">
              {/* Active Section Header Strip */}
              <div className="article-section-pill-bar">
                <span>
                  View: <strong>{ARTICLE_SECTION_LABELS[activeSection]}</strong>
                </span>
                <button
                  type="button"
                  className="wiki-btn wiki-btn-sm"
                  onClick={() => setRadialOpen(true)}
                >
                  Switch views
                </button>
              </div>

              {/* 1. Lead Section & Curated Facts */}
              {(activeSection === 'overview' || activeSection === 'all') && (
              <section id="overview">
            <p className="wiki-lead-p">
              <strong>
                <i>{article.scientificName}</i>
              </strong>
              {article.primaryCommonName &&
              article.primaryCommonName.toLowerCase() !== article.scientificName.toLowerCase() ? (
                <>
                  {' '}
                  (commonly known as the <strong>{article.primaryCommonName}</strong>)
                </>
              ) : null}{' '}
              is {statusMeta.isExtinct ? 'an extinct prehistoric' : 'a cataloged'} animal species
              {article.genusId && article.genusName && (
                <>
                  {' '}
                  assigned to the genus{' '}
                  <WikiLink entityType="taxon" id={article.genusId} italic>
                    {article.genusName}
                  </WikiLink>
                </>
              )}
              {familyCrumb && (
                <>
                  {' '}
                  within family <WikiLink entityType="taxon" id={familyCrumb.taxonId}>{familyCrumb.taxonName}</WikiLink>
                </>
              )}
              {orderCrumb && (
                <>
                  {' '}
                  (order <WikiLink entityType="taxon" id={orderCrumb.taxonId}>{orderCrumb.taxonName}</WikiLink>
                  {classCrumb && (
                    <>
                      , class <WikiLink entityType="taxon" id={classCrumb.taxonId}>{classCrumb.taxonName}</WikiLink>
                    </>
                  )}
                  )
                </>
              )}
              . Its current conservation / paleobiological status is classified as{' '}
              <strong>{statusMeta.label}</strong>
              <CitationRefBadges
                numbers={article.speciesCitationNumbers}
                references={article.references}
                onHighlight={handleHighlightCite}
              />
              .
            </p>

            {publishedFacts.map((fact) => (
              <p key={fact.factId} className="wiki-lead-p">
                <AutoLinkedText
                  text={fact.factText}
                  targets={article.autoLinkTargets}
                  selfTitle={article.scientificName}
                />
                <CitationRefBadges
                  numbers={fact.citationNumbers}
                  references={article.references}
                  onHighlight={handleHighlightCite}
                />
              </p>
            ))}
          </section>
          )}

          {/* 2. Vernacular Names */}
          {(activeSection === 'vernacular' || activeSection === 'all') && (
            <section id="vernacular">
              <h2 className="wiki-h2">
                <span>Vernacular &amp; multilingual names</span>
                <button
                  type="button"
                  className="wiki-edit-section-link"
                  onClick={() => setActiveTab('edit')}
                >
                  [edit names]
                </button>
              </h2>
              {article.commonNames.length === 0 ? (
                <p style={{ color: '#54595d', fontSize: '0.88rem' }}>
                  No vernacular names recorded yet for <i>{article.scientificName}</i>.
                </p>
              ) : (
                <>
                  <p style={{ margin: '0 0 10px', fontSize: '0.92rem' }}>
                    Across international zoological checklists and Wikidata lexical crosswalks,{' '}
                    <i>{article.scientificName}</i> is recorded under {article.commonNames.length} vernacular designations:
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                    {article.commonNames.map((cn) => (
                      <span
                        key={cn.commonNameId}
                        style={{
                          background: '#f8f9fa',
                          border: '1px solid #eaecf0',
                          padding: '3px 9px',
                          borderRadius: 2,
                          fontSize: '0.83rem',
                        }}
                      >
                        <strong>{cn.commonName}</strong>{' '}
                        <span style={{ color: '#54595d', fontSize: '0.76rem' }}>
                          ({getLanguageLabel(cn.language).split(' ')[0]})
                        </span>
                      </span>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* 3. Habitat, Biogeography & Geological Intervals */}
          {(activeSection === 'habitat' || activeSection === 'all') && (
          <section id="habitat-biogeography">
            <h2 className="wiki-h2 wiki-h2-clear">
              <span>Habitat, biogeography &amp; geological distribution</span>
              <button type="button" className="wiki-edit-section-link" onClick={() => setActiveTab('edit')}>
                [add occurrence]
              </button>
            </h2>
            <p style={{ margin: '0 0 10px', fontSize: '0.93rem' }}>
              Spatiotemporal presence of <i>{article.scientificName}</i> across IUCN Global Ecosystem Typology (GET
              v2.1) biomes, paleoenvironments, and biogeographic provinces. Select any map pin or biome filter below to
              inspect sympatric co-occurring fauna:
            </p>
            <BiogeographicExplorer
              speciesId={article.speciesId}
              scientificName={article.scientificName}
              isExtinct={statusMeta.isExtinct}
              occurrences={article.occurrences}
              references={article.references}
              onHighlightCite={handleHighlightCite}
            />
          </section>
          )}

          {/* 4. Ecological Interactions & Food Web */}
          {(activeSection === 'network' || activeSection === 'all') && (
          <section id="ecological-network">
            <h2 className="wiki-h2 wiki-h2-clear">
              <span>Ecological interactions &amp; trophic network</span>
              <button type="button" className="wiki-edit-section-link" onClick={() => setActiveTab('edit')}>
                [add interaction]
              </button>
            </h2>
            <p style={{ margin: '0 0 10px', fontSize: '0.93rem' }}>
              Directed biotic interactions involving <i>{article.scientificName}</i>. Toggle{' '}
              <strong>2-Hop Trophic Cascade</strong> to trace indirect food-web relationships, or click any node/edge to
              inspect empirical evidence and recenter the graph:
            </p>

            {network && (
              <EcologicalNetworkGraph
                graph={network}
                hops={hops}
                onHopsChange={handleHopsChange}
                onRecenterSpecies={(sid) => navigate(`/wiki/species/${sid}`)}
              />
            )}

            {/* Structured Trophic Tables */}
            <div id="trophic-tables">
              {outgoingInteractions.length > 0 && (
                <>
                  <h3 className="wiki-h3">
                    Prey, Hosts &amp; Outgoing Trophic Links ({outgoingInteractions.length})
                  </h3>
                  <table className="wikitable">
                    <thead>
                      <tr>
                        <th>Relationship</th>
                        <th>Target Species</th>
                        <th>Evidence Basis</th>
                        <th>Ecosystem &amp; Epoch</th>
                        <th>Ref</th>
                      </tr>
                    </thead>
                    <tbody>
                      {outgoingInteractions.map((ie) => {
                        const relSt = getRelationshipStyle(ie.relationshipType);
                        const tgtMeta = getLifeStatusMeta(ie.targetLifeStatus);
                        return (
                          <tr key={ie.interactionId}>
                            <td>
                              <span
                                className="rel-pill"
                                style={{ background: relSt.bg, color: relSt.color }}
                              >
                                {relSt.verbOut}
                              </span>
                            </td>
                            <td>
                              <WikiLink entityType="species" id={ie.targetSpeciesId} italic>
                                {tgtMeta.isExtinct ? '†' : ''}
                                {ie.targetScientificName}
                              </WikiLink>
                              {ie.targetCommonName && (
                                <span style={{ color: '#54595d', marginLeft: 6 }}>
                                  ({ie.targetCommonName})
                                </span>
                              )}
                              {ie.interactionFacts.map((note, idx) => (
                                <div key={idx} style={{ fontSize: '0.77rem', color: '#54595d', marginTop: 2 }}>
                                  {note}
                                </div>
                              ))}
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
                              {ie.intervalId && ie.intervalName && (
                                <div style={{ fontSize: '0.76rem', color: '#54595d' }}>
                                  <WikiLink entityType="interval" id={ie.intervalId}>
                                    {ie.intervalName}
                                  </WikiLink>
                                </div>
                              )}
                            </td>
                            <td>
                              <CitationRefBadges
                                numbers={ie.citationNumbers}
                                references={article.references}
                                onHighlight={handleHighlightCite}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}

              {incomingInteractions.length > 0 && (
                <>
                  <h3 className="wiki-h3">
                    Predators, Parasites &amp; Incoming Biotic Links ({incomingInteractions.length})
                  </h3>
                  <table className="wikitable">
                    <thead>
                      <tr>
                        <th>Relationship</th>
                        <th>Source Species</th>
                        <th>Evidence Basis</th>
                        <th>Ecosystem &amp; Epoch</th>
                        <th>Ref</th>
                      </tr>
                    </thead>
                    <tbody>
                      {incomingInteractions.map((ie) => {
                        const relSt = getRelationshipStyle(ie.relationshipType);
                        const srcMeta = getLifeStatusMeta(ie.sourceLifeStatus);
                        return (
                          <tr key={ie.interactionId}>
                            <td>
                              <span
                                className="rel-pill"
                                style={{ background: relSt.bg, color: relSt.color }}
                              >
                                {relSt.verbIn}
                              </span>
                            </td>
                            <td>
                              <WikiLink entityType="species" id={ie.sourceSpeciesId} italic>
                                {srcMeta.isExtinct ? '†' : ''}
                                {ie.sourceScientificName}
                              </WikiLink>
                              {ie.sourceCommonName && (
                                <span style={{ color: '#54595d', marginLeft: 6 }}>
                                  ({ie.sourceCommonName})
                                </span>
                              )}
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
                              {ie.intervalId && ie.intervalName && (
                                <div style={{ fontSize: '0.76rem', color: '#54595d' }}>
                                  <WikiLink entityType="interval" id={ie.intervalId}>
                                    {ie.intervalName}
                                  </WikiLink>
                                </div>
                              )}
                            </td>
                            <td>
                              <CitationRefBadges
                                numbers={ie.citationNumbers}
                                references={article.references}
                                onHighlight={handleHighlightCite}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </section>
          )}

          {/* 5. Taxonomic Neighborhood & Clade Tree */}
          {(activeSection === 'taxonomy' || activeSection === 'all') && (
          <section id="taxonomy-clade">
            <h2 className="wiki-h2 wiki-h2-clear">
              <span>Taxonomic classification &amp; clade neighborhood</span>
            </h2>
            <CladeTreeExplorer
              focusTaxonId={article.genusId}
              highlightSpeciesId={article.speciesId}
              genusSiblings={article.genusSiblings}
            />
          </section>
          )}

          {/* 6. References & Bibliographic Sources */}
          {(activeSection === 'references' || activeSection === 'all') && (
          <section id="references">
            <h2 className="wiki-h2 wiki-h2-clear">
              <span>References</span>
              <button type="button" className="wiki-edit-section-link" onClick={() => setActiveTab('edit')}>
                [manage citations]
              </button>
            </h2>
            {article.references.length === 0 ? (
              <p style={{ color: '#54595d', fontSize: '0.88rem' }}>
                No bibliographic sources linked yet. Use the Edit tab to attach citations.
              </p>
            ) : (
              <ol className="wiki-references-list">
                {article.references.map((ref) => (
                  <li
                    key={ref.refNumber}
                    id={`cite_note-${ref.refNumber}`}
                    className={highlightedCite === ref.refNumber ? 'cite-highlight' : undefined}
                  >
                    <strong>{ref.title}.</strong>{' '}
                    <span style={{ color: '#3a3f45' }}>{ref.citationDetails}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
          )}

          {/* Wikipedia Bottom Categories Box */}
          <div className="wiki-catlinks">
            <strong>Categories:</strong>{' '}
            {article.lineage.slice(-4).map((crumb, idx) => (
              <React.Fragment key={crumb.taxonId}>
                {idx > 0 && ' | '}
                <WikiLink entityType="taxon" id={crumb.taxonId}>
                  {crumb.taxonName}
                </WikiLink>
              </React.Fragment>
            ))}
            {' | '}
            <Link to={`/wiki/species?lifeStatus=${article.lifeStatus}`}>{statusMeta.label} fauna</Link>
            {article.collections.map((c) => (
              <React.Fragment key={c.collectionId}>
                {' | '}
                <Link to={`/wiki/collection/${c.collectionId}`}>{c.title}</Link>
              </React.Fragment>
            ))}
          </div>
            </div>
          </div>

          {/* Bottom-Docked Switch Views Radial Menu */}
          <div className="species-bottom-dock">
            <SpeciesRadialMenu
              activeSection={activeSection}
              onSelectSection={(sec) => setActiveSection(sec)}
              open={radialOpen}
              onToggle={setRadialOpen}
              counts={{
                commonNames: article.commonNames.length,
                occurrences: article.occurrences.length,
                interactions: article.interactions.length,
                references: article.references.length,
              }}
            />
          </div>
        </div>
      )}
    </WikiLayout>
  );
};
