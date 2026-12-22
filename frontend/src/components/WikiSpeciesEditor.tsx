import React, { useEffect, useState } from 'react';
import { Calendar, Plus, Save, Trash2 } from 'lucide-react';
import { wikiApi } from '../api/client';
import type {
  LookupsDto,
  ReferenceSourceDto,
  SearchResultItem,
  SpeciesArticleDto,
} from '../types/wiki';
import { getLanguageLabel, humanizeEnum } from '../utils/taxonomyAndTime';

export const WikiSpeciesEditor: React.FC<{
  article: SpeciesArticleDto;
  onRefresh: () => Promise<void>;
}> = ({ article, onRefresh }) => {
  const [lookups, setLookups] = useState<LookupsDto | null>(null);
  const [sources, setSources] = useState<ReferenceSourceDto[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // 1. Core profile state
  const [scientificName, setScientificName] = useState(article.scientificName);
  const [genusId, setGenusId] = useState<string>(article.genusId ? String(article.genusId) : '');
  const [lifeStatus, setLifeStatus] = useState(article.lifeStatus);

  // Inline create genus helper
  const [showNewGenus, setShowNewGenus] = useState(false);
  const [newGenusName, setNewGenusName] = useState('');
  const [newGenusParentId, setNewGenusParentId] = useState<string>('');

  // 2. Common name state
  const [newCommonName, setNewCommonName] = useState('');
  const [newLang, setNewLang] = useState('en');

  // 3. Occurrence state
  const [occEcoId, setOccEcoId] = useState<string>('1');
  const [occRegId, setOccRegId] = useState<string>('1');
  const [occIntvId, setOccIntvId] = useState<string>('1');
  const [occStatus, setOccStatus] = useState<string>('CONFIRMED');
  const [occSourceId, setOccSourceId] = useState<string>('');

  // 4. Ecological Interaction state
  const [intDirection, setIntDirection] = useState<'OUTGOING' | 'INCOMING'>('OUTGOING');
  const [partnerQuery, setPartnerQuery] = useState('');
  const [partnerHits, setPartnerHits] = useState<SearchResultItem[]>([]);
  const [selectedPartner, setSelectedPartner] = useState<{ id: number; name: string } | null>(null);
  const [intRelType, setIntRelType] = useState('PREDATION');
  const [intEvStatus, setIntEvStatus] = useState('DIRECT_OBSERVATION');
  const [intEcoId, setIntEcoId] = useState<string>('');
  const [intIntvId, setIntIntvId] = useState<string>('');
  const [intFactNote, setIntFactNote] = useState('');
  const [intSourceId, setIntSourceId] = useState<string>('');

  // 5. Facts & Citations state
  const [newFactText, setNewFactText] = useState('');
  const [newFactStatus, setNewFactStatus] = useState('PUBLISHED');
  const [newFactSourceId, setNewFactSourceId] = useState<string>('');
  const [editingFactId, setEditingFactId] = useState<number | null>(null);
  const [editingFactText, setEditingFactText] = useState('');
  const [editingFactStatus, setEditingFactStatus] = useState('PUBLISHED');
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10));

  // 6. New Reference Source & Attach Citation state
  const [newSourceTitle, setNewSourceTitle] = useState('');
  const [newSourceDetails, setNewSourceDetails] = useState('');
  const [attachSourceId, setAttachSourceId] = useState<string>('');

  useEffect(() => {
    wikiApi.getLookups().then(setLookups).catch(() => {});
    wikiApi.searchSources('', 60).then(setSources).catch(() => {});
  }, []);

  useEffect(() => {
    setScientificName(article.scientificName);
    setGenusId(article.genusId ? String(article.genusId) : '');
    setLifeStatus(article.lifeStatus);
  }, [article]);

  // Partner species search for interaction builder
  useEffect(() => {
    if (partnerQuery.trim().length < 2) {
      setPartnerHits([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await wikiApi.search(partnerQuery.trim(), 'species', 8);
        setPartnerHits(res.filter((r) => r.id !== article.speciesId));
      } catch {
        setPartnerHits([]);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [partnerQuery, article.speciesId]);

  const notify = (type: 'success' | 'error', msg: string) => {
    setFeedback({ type, msg });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveCore = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await wikiApi.updateSpecies(article.speciesId, {
        scientificName,
        genusId: genusId ? Number(genusId) : null,
        lifeStatus,
      });
      await onRefresh();
      notify('success', 'Updated core species classification and conservation status.');
    } catch (err: any) {
      notify('error', err.message || 'Failed to update species.');
    }
  };

  const handleCreateGenus = async () => {
    if (!newGenusName.trim()) return;
    try {
      const created = await wikiApi.createTaxon({
        parentTaxonId: newGenusParentId ? Number(newGenusParentId) : 2, // default Animalia if blank
        taxonName: newGenusName.trim(),
        taxonomicRank: 'GENUS',
      });
      const refreshedLookups = await wikiApi.getLookups();
      setLookups(refreshedLookups);
      setGenusId(String(created.taxonId));
      setShowNewGenus(false);
      setNewGenusName('');
      notify('success', `Created genus ${created.taxonName} in taxonomic_groups.`);
    } catch (err: any) {
      notify('error', err.message || 'Failed to create genus.');
    }
  };

  const handleToggleCollection = async (collectionId: number, currentlyMember: boolean) => {
    try {
      if (currentlyMember) {
        await wikiApi.removeCollectionMembership(article.speciesId, collectionId);
      } else {
        await wikiApi.addCollectionMembership(article.speciesId, collectionId);
      }
      await onRefresh();
      notify('success', 'Updated thematic collection membership.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleAddCommonName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommonName.trim()) return;
    try {
      await wikiApi.addCommonName(article.speciesId, newCommonName.trim(), newLang);
      setNewCommonName('');
      await onRefresh();
      notify('success', 'Added vernacular common name.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleAddOccurrence = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await wikiApi.addOccurrence(article.speciesId, {
        ecosystemId: Number(occEcoId),
        regionId: Number(occRegId),
        intervalId: Number(occIntvId),
        occurrenceStatus: occStatus,
        citationSourceId: occSourceId ? Number(occSourceId) : null,
      });
      await onRefresh();
      notify('success', 'Recorded spatiotemporal habitat occurrence.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleAddInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartner) {
      notify('error', 'Please select a partner species from the search dropdown first.');
      return;
    }
    try {
      const sourceId = intDirection === 'OUTGOING' ? article.speciesId : selectedPartner.id;
      const targetId = intDirection === 'OUTGOING' ? selectedPartner.id : article.speciesId;
      await wikiApi.createInteraction({
        sourceSpeciesId: sourceId,
        targetSpeciesId: targetId,
        relationshipType: intRelType,
        evidenceStatus: intEvStatus,
        ecosystemId: intEcoId ? Number(intEcoId) : null,
        intervalId: intIntvId ? Number(intIntvId) : null,
        interactionFactText: intFactNote.trim() || undefined,
        citationSourceId: intSourceId ? Number(intSourceId) : null,
      });
      setSelectedPartner(null);
      setPartnerQuery('');
      setIntFactNote('');
      await onRefresh();
      notify('success', 'Added directed ecological interaction to the biotic network.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFactText.trim()) return;
    try {
      await wikiApi.createFact({
        factText: newFactText.trim(),
        publicationStatus: newFactStatus,
        subjectType: 'SPECIES',
        subjectId: article.speciesId,
        citationSourceId: newFactSourceId ? Number(newFactSourceId) : null,
      });
      setNewFactText('');
      await onRefresh();
      notify('success', newFactStatus === 'PUBLISHED' ? 'Fact published.' : 'Fact saved.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleCreateSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceTitle.trim() || !newSourceDetails.trim()) return;
    try {
      const created = await wikiApi.createSource(newSourceTitle.trim(), newSourceDetails.trim());
      const updatedSources = await wikiApi.searchSources('', 60);
      setSources(updatedSources);
      setAttachSourceId(String(created.sourceId));
      setNewSourceTitle('');
      setNewSourceDetails('');
      notify('success', `Added bibliographic reference source #${created.sourceId}.`);
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleAttachSpeciesCitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attachSourceId) return;
    try {
      await wikiApi.attachCitation(Number(attachSourceId), 'SPECIES', article.speciesId);
      await onRefresh();
      notify('success', 'Attached citation to species article.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const memberCollectionIds = new Set(article.collections.map((c) => c.collectionId));

  return (
    <div>
      <div
        style={{
          background: '#f8f9fa',
          border: '1px solid #c8ccd1',
          padding: '10px 14px',
          marginBottom: 16,
          fontSize: '0.85rem',
        }}
      >
        <strong>Wikipedia Structured Editor (3NF PostgreSQL Mode):</strong> All edits execute parameterized{' '}
        <code>Spring JDBC</code> transactions directly against <code>animal_species</code>,{' '}
        <code>species_common_names</code>, <code>species_occurrences</code>, <code>ecological_interactions</code>,
        and the Exclusive Arc tables <code>fact_subjects</code> &amp; <code>entity_citations</code>.
      </div>

      {feedback && (
        <div className={`wiki-toast ${feedback.type}`}>
          <strong>{feedback.type === 'success' ? 'Saved: ' : 'Constraint / Validation Error: '}</strong>
          {feedback.msg}
        </div>
      )}

      <div className="wiki-editor-grid">
        {/* 1. Core Classification & Collections */}
        <section className="wiki-editor-card">
          <h3 className="wiki-h3" style={{ marginTop: 0 }}>
            1. Core Taxobox &amp; Conservation Status
          </h3>
          <form onSubmit={handleSaveCore}>
            <div className="wiki-field">
              <label>Scientific Binomial Name</label>
              <input
                className="wiki-input"
                value={scientificName}
                onChange={(e) => setScientificName(e.target.value)}
                required
              />
            </div>

            <div className="wiki-field">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <label>Genus (taxonomic_groups)</label>
                <button
                  type="button"
                  className="wiki-edit-section-link"
                  onClick={() => setShowNewGenus((v) => !v)}
                >
                  {showNewGenus ? '[cancel]' : '[+ new genus]'}
                </button>
              </div>
              <select className="wiki-select" value={genusId} onChange={(e) => setGenusId(e.target.value)}>
                <option value="">— Unassigned Genus —</option>
                {lookups?.genera.map((g) => (
                  <option key={g.taxonId} value={g.taxonId}>
                    {g.taxonName} ({g.taxonomicRank})
                  </option>
                ))}
              </select>
            </div>

            {showNewGenus && (
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #a3c1f7',
                  padding: 10,
                  marginBottom: 10,
                }}
              >
                <div className="wiki-field">
                  <label>New Genus Name</label>
                  <input
                    className="wiki-input"
                    placeholder="e.g. Panthera"
                    value={newGenusName}
                    onChange={(e) => setNewGenusName(e.target.value)}
                  />
                </div>
                <div className="wiki-field">
                  <label>Parent Family / Clade</label>
                  <select
                    className="wiki-select"
                    value={newGenusParentId}
                    onChange={(e) => setNewGenusParentId(e.target.value)}
                  >
                    <option value="">Select parent taxon…</option>
                    {lookups?.allTaxa
                      .filter((t) => t.taxonomicRank !== 'GENUS' && t.taxonomicRank !== 'SUBGENUS')
                      .map((t) => (
                        <option key={t.taxonId} value={t.taxonId}>
                          {t.taxonName} ({t.taxonomicRank})
                        </option>
                      ))}
                  </select>
                </div>
                <button type="button" className="wiki-btn wiki-btn-sm wiki-btn-primary" onClick={handleCreateGenus}>
                  Create Genus
                </button>
              </div>
            )}

            <div className="wiki-field">
              <label>IUCN / Paleobiological Life Status</label>
              <select className="wiki-select" value={lifeStatus} onChange={(e) => setLifeStatus(e.target.value)}>
                {lookups?.lifeStatuses.map((st) => (
                  <option key={st} value={st}>
                    {humanizeEnum(st)} ({st})
                  </option>
                ))}
              </select>
            </div>

            <button type="submit" className="wiki-btn wiki-btn-primary">
              <Save size={14} /> Save Species Profile
            </button>
          </form>

          <hr style={{ border: 'none', borderTop: '1px solid #eaecf0', margin: '16px 0 12px' }} />
          <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 8 }}>
            Thematic Collection Portals:
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {lookups?.collections.map((coll) => {
              const active = memberCollectionIds.has(coll.collectionId);
              return (
                <button
                  key={coll.collectionId}
                  type="button"
                  className={`filter-chip ${active ? 'active' : ''}`}
                  onClick={() => handleToggleCollection(coll.collectionId, active)}
                >
                  {active ? '✓ ' : '+ '}
                  {coll.title}
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Multilingual Vernacular Names */}
        <section className="wiki-editor-card">
          <h3 className="wiki-h3" style={{ marginTop: 0 }}>
            2. Vernacular / Common Names ({article.commonNames.length})
          </h3>
          <form onSubmit={handleAddCommonName} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              className="wiki-input"
              placeholder="Common name (e.g. Gray Wolf, Boz kurt)…"
              value={newCommonName}
              onChange={(e) => setNewCommonName(e.target.value)}
              required
            />
            <select
              className="wiki-select"
              style={{ width: 135 }}
              value={newLang}
              onChange={(e) => setNewLang(e.target.value)}
            >
              {['en', 'tr', 'de', 'fr', 'es', 'it', 'pt', 'ru', 'zh', 'ja', 'ar'].map((code) => (
                <option key={code} value={code}>
                  {getLanguageLabel(code).split(' ')[0]} ({code})
                </option>
              ))}
            </select>
            <button type="submit" className="wiki-btn wiki-btn-primary">
              <Plus size={14} /> Add
            </button>
          </form>

          <div style={{ maxHeight: 230, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {article.commonNames.map((cn) => (
              <div
                key={cn.commonNameId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '4px 8px',
                  background: '#ffffff',
                  border: '1px solid #eaecf0',
                  fontSize: '0.82rem',
                }}
              >
                <span>
                  <strong>{cn.commonName}</strong>{' '}
                  <span style={{ color: '#54595d' }}>({getLanguageLabel(cn.language)})</span>
                </span>
                <button
                  type="button"
                  className="wiki-btn wiki-btn-sm wiki-btn-danger"
                  onClick={async () => {
                    try {
                      await wikiApi.deleteCommonName(article.speciesId, cn.commonNameId);
                      await onRefresh();
                    } catch (err: any) {
                      notify('error', err.message);
                    }
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Spatiotemporal & Habitat Occurrences */}
        <section className="wiki-editor-card">
          <h3 className="wiki-h3" style={{ marginTop: 0 }}>
            3. Habitat &amp; Biogeographic Occurrences ({article.occurrences.length})
          </h3>
          <form onSubmit={handleAddOccurrence}>
            <div className="wiki-field">
              <label>Ecosystem / Biome (IUCN GET)</label>
              <select className="wiki-select" value={occEcoId} onChange={(e) => setOccEcoId(e.target.value)}>
                {lookups?.ecosystems.map((e) => (
                  <option key={e.ecosystemId} value={e.ecosystemId}>
                    {e.ecosystemName}
                  </option>
                ))}
              </select>
            </div>
            <div className="wiki-field">
              <label>Biogeographic Region / Fossil Basin</label>
              <select className="wiki-select" value={occRegId} onChange={(e) => setOccRegId(e.target.value)}>
                {lookups?.regions.map((r) => (
                  <option key={r.regionId} value={r.regionId}>
                    {r.regionName}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="wiki-field">
                <label>Geological Time Interval</label>
                <select className="wiki-select" value={occIntvId} onChange={(e) => setOccIntvId(e.target.value)}>
                  {lookups?.intervals.map((ti) => (
                    <option key={ti.intervalId} value={ti.intervalId}>
                      {ti.intervalName} ({ti.temporalExtent})
                    </option>
                  ))}
                </select>
              </div>
              <div className="wiki-field">
                <label>Occurrence Status</label>
                <select className="wiki-select" value={occStatus} onChange={(e) => setOccStatus(e.target.value)}>
                  {lookups?.occurrenceStatuses.map((s) => (
                    <option key={s} value={s}>
                      {humanizeEnum(s)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="wiki-field">
              <label>Citation Reference Source (Optional)</label>
              <select className="wiki-select" value={occSourceId} onChange={(e) => setOccSourceId(e.target.value)}>
                <option value="">— None —</option>
                {sources.map((s) => (
                  <option key={s.sourceId} value={s.sourceId}>
                    [{s.sourceId}] {s.title.slice(0, 68)}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="wiki-btn wiki-btn-primary">
              <Plus size={14} /> Record Occurrence
            </button>
          </form>

          <div style={{ marginTop: 12, maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {article.occurrences.map((occ) => (
              <div
                key={occ.occurrenceId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 8px',
                  background: '#ffffff',
                  border: '1px solid #eaecf0',
                  fontSize: '0.78rem',
                }}
              >
                <span>
                  <strong>{occ.regionName}</strong> • {occ.ecosystemName.slice(0, 28)}… • {occ.intervalName} (
                  {occ.occurrenceStatus})
                </span>
                <button
                  type="button"
                  className="wiki-btn wiki-btn-sm wiki-btn-danger"
                  onClick={async () => {
                    try {
                      await wikiApi.deleteOccurrence(article.speciesId, occ.occurrenceId);
                      await onRefresh();
                    } catch (err: any) {
                      notify('error', err.message);
                    }
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Directed Ecological Interactions */}
        <section className="wiki-editor-card">
          <h3 className="wiki-h3" style={{ marginTop: 0 }}>
            4. Ecological Network Interactions ({article.interactions.length})
          </h3>
          <form onSubmit={handleAddInteraction}>
            <div className="wiki-field">
              <label>Interaction Direction</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={`filter-chip ${intDirection === 'OUTGOING' ? 'active' : ''}`}
                  onClick={() => setIntDirection('OUTGOING')}
                >
                  {article.scientificName} → Partner
                </button>
                <button
                  type="button"
                  className={`filter-chip ${intDirection === 'INCOMING' ? 'active' : ''}`}
                  onClick={() => setIntDirection('INCOMING')}
                >
                  Partner → {article.scientificName}
                </button>
              </div>
            </div>

            <div className="wiki-field" style={{ position: 'relative' }}>
              <label>Partner Species</label>
              {selectedPartner ? (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 10px',
                    background: '#eaf3ff',
                    border: '1px solid #3366cc',
                  }}
                >
                  <i>
                    <strong>{selectedPartner.name}</strong>
                  </i>
                  <button
                    type="button"
                    className="wiki-btn wiki-btn-sm"
                    onClick={() => setSelectedPartner(null)}
                  >
                    Change
                  </button>
                </div>
              ) : (
                <>
                  <input
                    className="wiki-input"
                    placeholder="Type scientific or common name to search…"
                    value={partnerQuery}
                    onChange={(e) => setPartnerQuery(e.target.value)}
                  />
                  {partnerHits.length > 0 && (
                    <div
                      style={{
                        border: '1px solid #a2a9b1',
                        background: '#ffffff',
                        maxHeight: 165,
                        overflowY: 'auto',
                        marginTop: 2,
                      }}
                    >
                      {partnerHits.map((hit) => (
                        <div
                          key={hit.id}
                          style={{ padding: '6px 10px', cursor: 'pointer', borderBottom: '1px solid #eaecf0' }}
                          onClick={() => {
                            setSelectedPartner({ id: hit.id, name: hit.title });
                            setPartnerHits([]);
                          }}
                        >
                          <i>
                            <strong>{hit.title}</strong>
                          </i>{' '}
                          {hit.subtitle && <span style={{ color: '#54595d' }}>— {hit.subtitle}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="wiki-field">
                <label>Relationship Type</label>
                <select className="wiki-select" value={intRelType} onChange={(e) => setIntRelType(e.target.value)}>
                  {lookups?.relationshipTypes.map((rt) => (
                    <option key={rt} value={rt}>
                      {humanizeEnum(rt)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="wiki-field">
                <label>Evidence Status</label>
                <select className="wiki-select" value={intEvStatus} onChange={(e) => setIntEvStatus(e.target.value)}>
                  {lookups?.evidenceStatuses.map((ev) => (
                    <option key={ev} value={ev}>
                      {humanizeEnum(ev)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="wiki-field">
                <label>Ecosystem Context (Optional)</label>
                <select className="wiki-select" value={intEcoId} onChange={(e) => setIntEcoId(e.target.value)}>
                  <option value="">— Any / Unspecified —</option>
                  {lookups?.ecosystems.map((e) => (
                    <option key={e.ecosystemId} value={e.ecosystemId}>
                      {e.ecosystemName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="wiki-field">
                <label>Time Interval (Optional)</label>
                <select className="wiki-select" value={intIntvId} onChange={(e) => setIntIntvId(e.target.value)}>
                  <option value="">— Any / Unspecified —</option>
                  {lookups?.intervals.map((ti) => (
                    <option key={ti.intervalId} value={ti.intervalId}>
                      {ti.intervalName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="wiki-field">
              <label>Interaction Note / Fact (Optional — stored via fact_subjects)</label>
              <input
                className="wiki-input"
                placeholder="e.g. Documented via stomach content analysis in boreal pack territories."
                value={intFactNote}
                onChange={(e) => setIntFactNote(e.target.value)}
              />
            </div>

            <div className="wiki-field">
              <label>Citation Source (Optional)</label>
              <select className="wiki-select" value={intSourceId} onChange={(e) => setIntSourceId(e.target.value)}>
                <option value="">— None —</option>
                {sources.map((s) => (
                  <option key={s.sourceId} value={s.sourceId}>
                    [{s.sourceId}] {s.title.slice(0, 68)}
                  </option>
                ))}
              </select>
            </div>

            <button type="submit" className="wiki-btn wiki-btn-primary">
              <Plus size={14} /> Add Network Interaction
            </button>
          </form>

          <div style={{ marginTop: 12, maxHeight: 170, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {article.interactions.map((ie) => (
              <div
                key={ie.interactionId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 8px',
                  background: '#ffffff',
                  border: '1px solid #eaecf0',
                  fontSize: '0.78rem',
                }}
              >
                <span>
                  <i>{ie.sourceScientificName}</i> → <strong>{ie.relationshipType}</strong> →{' '}
                  <i>{ie.targetScientificName}</i> ({humanizeEnum(ie.evidenceStatus)})
                </span>
                <button
                  type="button"
                  className="wiki-btn wiki-btn-sm wiki-btn-danger"
                  onClick={async () => {
                    try {
                      await wikiApi.deleteInteraction(ie.interactionId);
                      await onRefresh();
                    } catch (err: any) {
                      notify('error', err.message);
                    }
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Full-Width Section 5: Encyclopedia Prose Facts, Citations & Main Page Scheduling */}
      <div className="wiki-editor-grid" style={{ marginTop: 18 }}>
        <section className="wiki-editor-card">
          <h3 className="wiki-h3" style={{ marginTop: 0 }}>
            5. Encyclopedia Prose Facts &amp; “Did You Know…” Scheduling
          </h3>
          <form onSubmit={handleAddFact} style={{ marginBottom: 14 }}>
            <div className="wiki-field">
              <label>New Curated Fact Paragraph</label>
              <textarea
                className="wiki-textarea"
                rows={3}
                placeholder="Write a scholarly natural-history, ecological, or paleontological paragraph…"
                value={newFactText}
                onChange={(e) => setNewFactText(e.target.value)}
                required
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="wiki-field">
                <label>Publication Status</label>
                <select
                  className="wiki-select"
                  value={newFactStatus}
                  onChange={(e) => setNewFactStatus(e.target.value)}
                >
                  {lookups?.publicationStatuses.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </select>
              </div>
              <div className="wiki-field">
                <label>Inline Footnote Reference Source</label>
                <select
                  className="wiki-select"
                  value={newFactSourceId}
                  onChange={(e) => setNewFactSourceId(e.target.value)}
                >
                  <option value="">— Optional —</option>
                  {sources.map((s) => (
                    <option key={s.sourceId} value={s.sourceId}>
                      [{s.sourceId}] {s.title.slice(0, 56)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button type="submit" className="wiki-btn wiki-btn-primary">
              <Plus size={14} /> Add Encyclopedia Fact
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {article.facts.map((f) => (
              <div
                key={f.factId}
                style={{
                  background: '#ffffff',
                  border: '1px solid #c8ccd1',
                  padding: '9px 11px',
                  fontSize: '0.83rem',
                }}
              >
                {editingFactId === f.factId ? (
                  <div>
                    <textarea
                      className="wiki-textarea"
                      rows={3}
                      value={editingFactText}
                      onChange={(e) => setEditingFactText(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                      <select
                        className="wiki-select"
                        style={{ width: 150 }}
                        value={editingFactStatus}
                        onChange={(e) => setEditingFactStatus(e.target.value)}
                      >
                        {lookups?.publicationStatuses.map((ps) => (
                          <option key={ps} value={ps}>
                            {ps}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="wiki-btn wiki-btn-sm wiki-btn-primary"
                        onClick={async () => {
                          try {
                            await wikiApi.updateFact(f.factId, editingFactText, editingFactStatus);
                            setEditingFactId(null);
                            await onRefresh();
                            notify('success', 'Updated fact.');
                          } catch (err: any) {
                            notify('error', err.message);
                          }
                        }}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="wiki-btn wiki-btn-sm"
                        onClick={() => setEditingFactId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ marginBottom: 6 }}>
                      <span
                        className="status-badge"
                        style={{ background: '#eaecf0', color: '#202122', marginRight: 6 }}
                      >
                        {f.publicationStatus}
                      </span>
                      {f.factText}
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="wiki-btn wiki-btn-sm"
                        onClick={() => {
                          setEditingFactId(f.factId);
                          setEditingFactText(f.factText);
                          setEditingFactStatus(f.publicationStatus);
                        }}
                      >
                        Edit text
                      </button>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <input
                          type="date"
                          className="wiki-input"
                          style={{ width: 138, padding: '2px 6px', fontSize: '0.76rem' }}
                          value={scheduleDate}
                          onChange={(e) => setScheduleDate(e.target.value)}
                        />
                        <button
                          type="button"
                          className="wiki-btn wiki-btn-sm"
                          onClick={async () => {
                            try {
                              await wikiApi.scheduleDailyFact(scheduleDate, f.factId, 1);
                              notify(
                                'success',
                                f.publicationStatus === 'PUBLISHED'
                                  ? `Scheduled Fact #${f.factId} for Main Page “Did you know…” on ${scheduleDate}.`
                                  : `Scheduled Fact #${f.factId} for ${scheduleDate}. Publish the fact to show it on the Main Page.`
                              );
                            } catch (err: any) {
                              notify('error', err.message);
                            }
                          }}
                        >
                          <Calendar size={12} /> Feature on Main Page
                        </button>
                      </div>
                      <button
                        type="button"
                        className="wiki-btn wiki-btn-sm wiki-btn-danger"
                        onClick={async () => {
                          try {
                            await wikiApi.deleteFact(f.factId);
                            await onRefresh();
                          } catch (err: any) {
                            notify('error', err.message);
                          }
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* 6. Academic Reference Sources & Exclusive Arc Citations */}
        <section className="wiki-editor-card">
          <h3 className="wiki-h3" style={{ marginTop: 0 }}>
            6. Bibliographic Sources &amp; Article Citations ({article.references.length})
          </h3>

          <form onSubmit={handleAttachSpeciesCitation} style={{ marginBottom: 14 }}>
            <div className="wiki-field">
              <label>Attach Existing Reference Source to Species</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  className="wiki-select"
                  value={attachSourceId}
                  onChange={(e) => setAttachSourceId(e.target.value)}
                >
                  <option value="">Select reference source…</option>
                  {sources.map((s) => (
                    <option key={s.sourceId} value={s.sourceId}>
                      [{s.sourceId}] {s.title.slice(0, 68)}
                    </option>
                  ))}
                </select>
                <button type="submit" className="wiki-btn wiki-btn-primary">
                  Cite
                </button>
              </div>
            </div>
          </form>

          <form
            onSubmit={handleCreateSource}
            style={{
              background: '#ffffff',
              border: '1px solid #eaecf0',
              padding: 12,
              marginBottom: 12,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: 8 }}>
              Register New Academic Monograph / Dataset Source
            </div>
            <div className="wiki-field">
              <label>Source Title (Unique)</label>
              <input
                className="wiki-input"
                placeholder="e.g. Mech, L. D. & Boitani, L. (2003). Wolves: Behavior, Ecology, and Conservation"
                value={newSourceTitle}
                onChange={(e) => setNewSourceTitle(e.target.value)}
                required
              />
            </div>
            <div className="wiki-field">
              <label>Full Bibliographic Citation / DOI / URL</label>
              <textarea
                className="wiki-textarea"
                rows={2}
                placeholder="University of Chicago Press, ISBN 978-0226516967."
                value={newSourceDetails}
                onChange={(e) => setNewSourceDetails(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="wiki-btn wiki-btn-sm wiki-btn-primary">
              <Plus size={13} /> Create Reference Source
            </button>
          </form>

          <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: 6 }}>
            Active Citations on This Article:
          </div>
          <div style={{ maxHeight: 175, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {article.references.map((ref) => (
              <div
                key={ref.citationId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 8px',
                  background: '#ffffff',
                  border: '1px solid #eaecf0',
                  fontSize: '0.78rem',
                }}
              >
                <span>
                  <strong>[{ref.refNumber}]</strong> {ref.title} <em>({ref.targetType})</em>
                </span>
                <button
                  type="button"
                  className="wiki-btn wiki-btn-sm wiki-btn-danger"
                  onClick={async () => {
                    try {
                      await wikiApi.deleteCitation(ref.citationId);
                      await onRefresh();
                    } catch (err: any) {
                      notify('error', err.message);
                    }
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
