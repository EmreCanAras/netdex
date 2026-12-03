import type {
  CollectionArticleDto,
  CommonNameDto,
  CoOccurringSpeciesDto,
  DailyFactSelectionView,
  EcosystemArticleDto,
  EntityPreviewDto,
  EntityType,
  HabitatAtlasDto,
  IntervalArticleDto,
  LookupsDto,
  MainPageDto,
  NetworkGraphDto,
  ReferenceSourceDto,
  RegionArticleDto,
  SearchResultItem,
  SpeciesArticleDto,
  SpeciesSummary,
  TaxonArticleDto,
  TaxonCrumb,
  TaxonTreeNode,
} from '../types/wiki';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';

const previewCache = new Map<string, Promise<EntityPreviewDto>>();
let lookupsPromise: Promise<LookupsDto> | null = null;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.message) errMsg = body.message;
    } catch {
      // ignore non-json
    }
    throw new Error(errMsg);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export function clearPreviewCache(entityType?: EntityType, id?: number) {
  if (entityType && id != null) {
    previewCache.delete(`${entityType}:${id}`);
  } else {
    previewCache.clear();
  }
}

export function invalidateLookups() {
  lookupsPromise = null;
}

export const wikiApi = {
  getHome: (params?: { featuredSpeciesId?: number; date?: string }) => {
    const qs = new URLSearchParams();
    if (params?.featuredSpeciesId) qs.set('featuredSpeciesId', String(params.featuredSpeciesId));
    if (params?.date) qs.set('date', params.date);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<MainPageDto>(`/home${suffix}`);
  },

  getDailyFacts: (date?: string) => {
    const suffix = date ? `?date=${encodeURIComponent(date)}` : '';
    return request<DailyFactSelectionView>(`/daily-facts${suffix}`);
  },

  search: (q: string, type?: string, limit = 14) => {
    const qs = new URLSearchParams({ q, limit: String(limit) });
    if (type) qs.set('type', type);
    return request<SearchResultItem[]>(`/search?${qs.toString()}`);
  },

  getPreview: (entityType: EntityType, id: number): Promise<EntityPreviewDto> => {
    const key = `${entityType}:${id}`;
    const cached = previewCache.get(key);
    if (cached) return cached;
    const p = request<EntityPreviewDto>(`/preview/${entityType}/${id}`).catch((err) => {
      previewCache.delete(key);
      throw err;
    });
    previewCache.set(key, p);
    return p;
  },

  getRandomSpeciesId: () => request<{ speciesId: number }>('/random/species'),

  getLookups: (): Promise<LookupsDto> => {
    if (!lookupsPromise) {
      lookupsPromise = request<LookupsDto>('/lookups').catch((err) => {
        lookupsPromise = null;
        throw err;
      });
    }
    return lookupsPromise;
  },

  // Species
  listSpecies: (params: {
    q?: string;
    lifeStatus?: string;
    taxonId?: number;
    ecosystemId?: number;
    regionId?: number;
    intervalId?: number;
    collectionId?: number;
    sort?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request<SpeciesSummary[]>(`/species?${qs.toString()}`);
  },

  getSpeciesArticle: (id: number) => request<SpeciesArticleDto>(`/species/${id}`),

  getCoOccurring: (id: number, ecosystemId?: number, regionId?: number) => {
    const qs = new URLSearchParams();
    if (ecosystemId) qs.set('ecosystemId', String(ecosystemId));
    if (regionId) qs.set('regionId', String(regionId));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<CoOccurringSpeciesDto[]>(`/species/${id}/co-occurring${suffix}`);
  },

  createSpecies: (body: {
    scientificName: string;
    genusId: number | null;
    lifeStatus: string;
    initialCommonNameEn?: string;
    initialLeadFact?: string;
    initialSourceId?: number | null;
  }) => request<SpeciesArticleDto>('/species', { method: 'POST', body: JSON.stringify(body) }),

  updateSpecies: (
    id: number,
    body: { scientificName: string; genusId: number | null; lifeStatus: string }
  ) => {
    clearPreviewCache('species', id);
    return request<SpeciesArticleDto>(`/species/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },

  addCommonName: (speciesId: number, commonName: string, language: string) => {
    clearPreviewCache('species', speciesId);
    return request<CommonNameDto>(`/species/${speciesId}/common-names`, {
      method: 'POST',
      body: JSON.stringify({ commonName, language }),
    });
  },

  deleteCommonName: (speciesId: number, commonNameId: number) =>
    request<void>(`/species/${speciesId}/common-names/${commonNameId}`, { method: 'DELETE' }),

  addOccurrence: (
    speciesId: number,
    body: {
      ecosystemId: number;
      intervalId: number;
      regionId: number;
      occurrenceStatus: string;
      citationSourceId?: number | null;
    }
  ) =>
    request<{ occurrenceId: number }>(`/species/${speciesId}/occurrences`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deleteOccurrence: (speciesId: number, occurrenceId: number) =>
    request<void>(`/species/${speciesId}/occurrences/${occurrenceId}`, { method: 'DELETE' }),

  addCollectionMembership: (speciesId: number, collectionId: number) =>
    request<void>(`/species/${speciesId}/collections/${collectionId}`, { method: 'POST' }),

  removeCollectionMembership: (speciesId: number, collectionId: number) =>
    request<void>(`/species/${speciesId}/collections/${collectionId}`, { method: 'DELETE' }),

  // Ecological Network
  getSpeciesNetwork: (
    id: number,
    params?: { hops?: number; relationshipType?: string; evidenceStatus?: string; ecosystemId?: number }
  ) => {
    const qs = new URLSearchParams();
    if (params?.hops) qs.set('hops', String(params.hops));
    if (params?.relationshipType) qs.set('relationshipType', params.relationshipType);
    if (params?.evidenceStatus) qs.set('evidenceStatus', params.evidenceStatus);
    if (params?.ecosystemId) qs.set('ecosystemId', String(params.ecosystemId));
    return request<NetworkGraphDto>(`/network/species/${id}?${qs.toString()}`);
  },

  getEcosystemNetwork: (id: number, relationshipType?: string, evidenceStatus?: string) => {
    const qs = new URLSearchParams();
    if (relationshipType) qs.set('relationshipType', relationshipType);
    if (evidenceStatus) qs.set('evidenceStatus', evidenceStatus);
    return request<NetworkGraphDto>(`/network/ecosystem/${id}?${qs.toString()}`);
  },

  getGlobalNetwork: (params?: {
    relationshipType?: string;
    evidenceStatus?: string;
    ecosystemId?: number;
    intervalId?: number;
    maxEdges?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request<NetworkGraphDto>(`/network/global?${qs.toString()}`);
  },

  createInteraction: (body: {
    sourceSpeciesId: number;
    targetSpeciesId: number;
    ecosystemId?: number | null;
    intervalId?: number | null;
    relationshipType: string;
    evidenceStatus: string;
    interactionFactText?: string;
    citationSourceId?: number | null;
  }) =>
    request<{ interactionId: number }>('/interactions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deleteInteraction: (interactionId: number) =>
    request<void>(`/interactions/${interactionId}`, { method: 'DELETE' }),

  // Taxonomy & Clade Tree
  getRootTaxa: () => request<TaxonTreeNode[]>('/taxa/roots'),
  getChildTaxa: (id: number) => request<TaxonTreeNode[]>(`/taxa/${id}/children`),
  getTaxonNeighborhood: (id: number) => request<TaxonTreeNode[]>(`/taxa/${id}/neighborhood`),
  getTaxonArticle: (id: number) => request<TaxonArticleDto>(`/taxa/${id}`),
  createTaxon: (body: { parentTaxonId: number | null; taxonName: string; taxonomicRank: string }) => {
    invalidateLookups();
    return request<TaxonCrumb>('/taxa', { method: 'POST', body: JSON.stringify(body) });
  },

  // Portals & Habitat Atlas
  getHabitatAtlas: () => request<HabitatAtlasDto>('/habitats/atlas'),
  getNicheOccurrences: (ecosystemId?: number, regionId?: number, occurrenceStatus?: string) => {
    const qs = new URLSearchParams();
    if (ecosystemId) qs.set('ecosystemId', String(ecosystemId));
    if (regionId) qs.set('regionId', String(regionId));
    if (occurrenceStatus) qs.set('occurrenceStatus', occurrenceStatus);
    return request<CoOccurringSpeciesDto[]>(`/habitats/niche?${qs.toString()}`);
  },
  getEcosystemArticle: (id: number) => request<EcosystemArticleDto>(`/ecosystems/${id}`),
  getRegionArticle: (id: number) => request<RegionArticleDto>(`/regions/${id}`),
  getIntervalArticle: (id: number) => request<IntervalArticleDto>(`/intervals/${id}`),
  getCollectionArticle: (id: number) => request<CollectionArticleDto>(`/collections/${id}`),

  // Facts, Citations & Sources
  searchSources: (q = '', limit = 40) =>
    request<ReferenceSourceDto[]>(`/sources?q=${encodeURIComponent(q)}&limit=${limit}`),
  createSource: (title: string, citationDetails: string) =>
    request<ReferenceSourceDto>('/sources', {
      method: 'POST',
      body: JSON.stringify({ title, citationDetails }),
    }),
  attachCitation: (sourceId: number, targetType: string, targetId: number) =>
    request<{ citationId: number }>('/citations', {
      method: 'POST',
      body: JSON.stringify({ sourceId, targetType, targetId }),
    }),
  deleteCitation: (citationId: number) =>
    request<void>(`/citations/${citationId}`, { method: 'DELETE' }),
  createFact: (body: {
    factText: string;
    publicationStatus: string;
    subjectType: 'SPECIES' | 'ECOSYSTEM' | 'INTERACTION';
    subjectId: number;
    citationSourceId?: number | null;
  }) => request<{ factId: number }>('/facts', { method: 'POST', body: JSON.stringify(body) }),
  updateFact: (factId: number, factText: string, publicationStatus: string) =>
    request<void>(`/facts/${factId}`, {
      method: 'PUT',
      body: JSON.stringify({ factText, publicationStatus }),
    }),
  deleteFact: (factId: number) => request<void>(`/facts/${factId}`, { method: 'DELETE' }),
  scheduleDailyFact: (publicationDate: string, factId: number, displayOrder = 1) =>
    request<{ selectionId: number }>('/daily-facts/schedule', {
      method: 'POST',
      body: JSON.stringify({ publicationDate, factId, displayOrder }),
    }),
};
