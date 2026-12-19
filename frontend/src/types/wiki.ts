export type EntityType = 'species' | 'taxon' | 'ecosystem' | 'region' | 'interval' | 'collection';

export interface DbStats {
  speciesCount: number;
  extantOrAssessedCount: number;
  extinctCount: number;
  taxonCount: number;
  interactionCount: number;
  occurrenceCount: number;
  ecosystemCount: number;
  regionCount: number;
  intervalCount: number;
  collectionCount: number;
  factCount: number;
  citationCount: number;
  referenceSourceCount: number;
}

export interface SpeciesMediaItem {
  mediaId: number;
  imageUrl: string;
  thumbUrl: string | null;
  mediaRole: string;
  caption: string | null;
  attribution: string | null;
  licenseCode: string | null;
  sourceUrl: string | null;
  sourceProvider: string | null;
  widthPx: number | null;
  heightPx: number | null;
  isPrimary: boolean;
}

export interface SpeciesSummary {
  speciesId: number;
  scientificName: string;
  primaryCommonName: string | null;
  lifeStatus: string;
  genusId: number | null;
  genusName: string | null;
  parentTaxonName: string | null;
  parentTaxonomicRank: string | null;
  snippet: string;
  interactionCount: number;
  occurrenceCount: number;
  primaryThumbUrl?: string | null;
}

export interface DailyFactEntry {
  factId: number;
  displayOrder: number;
  factText: string;
  subjectType: 'SPECIES' | 'ECOSYSTEM' | 'INTERACTION' | 'GENERAL';
  subjectId: number | null;
  subjectTitle: string | null;
  subjectSubtitle: string | null;
}

export interface DailyFactSelectionView {
  selectionId: number | null;
  publicationDate: string | null;
  publicationStatus: string;
  items: DailyFactEntry[];
  availableDates: string[];
}

export interface CollectionCard {
  collectionId: number;
  title: string;
  description: string | null;
  speciesCount: number;
}

export interface EcosystemSummary {
  ecosystemId: number;
  ecosystemName: string;
  description: string | null;
  speciesCount: number;
  interactionCount: number;
}

export interface MainPageDto {
  stats: DbStats;
  featuredSpecies: SpeciesSummary | null;
  spotlightSpecies: SpeciesSummary[];
  dailyFacts: DailyFactSelectionView;
  collections: CollectionCard[];
  ecosystems: EcosystemSummary[];
}

export interface SearchResultItem {
  entityType: EntityType;
  id: number;
  title: string;
  subtitle: string | null;
  badge: string;
  snippet: string;
}

export interface EntityPreviewDto {
  entityType: EntityType;
  id: number;
  title: string;
  italicTitle: boolean;
  subtitle: string | null;
  statusBadge: string;
  taxonomyBreadcrumb: string;
  extract: string;
  metaPills: string[];
}

export interface CitationRef {
  citationId: number;
  sourceId: number;
  refNumber: number;
  title: string;
  citationDetails: string;
  targetType: string;
  targetId: number;
}

export interface ReferenceSourceDto {
  sourceId: number;
  title: string;
  citationDetails: string;
  usageCount: number;
}

export interface TaxonCrumb {
  taxonId: number;
  parentTaxonId: number | null;
  taxonName: string;
  taxonomicRank: string;
  depth: number;
}

export interface TaxonTreeNode {
  taxonId: number;
  parentTaxonId: number | null;
  taxonName: string;
  taxonomicRank: string;
  childTaxonCount: number;
  directSpeciesCount: number;
  subtreeSpeciesCount: number;
  subtreeExtinctCount: number;
}

export interface CommonNameDto {
  commonNameId: number;
  commonName: string;
  language: string;
}

export interface OccurrenceDto {
  occurrenceId: number;
  ecosystemId: number;
  ecosystemName: string;
  intervalId: number;
  intervalName: string;
  temporalExtent: string;
  regionId: number;
  regionName: string;
  occurrenceStatus: string;
  citationNumbers: number[];
  citationIds: number[];
}

export interface InteractionEdgeDto {
  interactionId: number;
  direction: 'OUTGOING' | 'INCOMING' | 'DIRECTED';
  sourceSpeciesId: number;
  sourceScientificName: string;
  sourceCommonName: string | null;
  sourceLifeStatus: string;
  targetSpeciesId: number;
  targetScientificName: string;
  targetCommonName: string | null;
  targetLifeStatus: string;
  relationshipType: string;
  evidenceStatus: string;
  ecosystemId: number | null;
  ecosystemName: string | null;
  intervalId: number | null;
  intervalName: string | null;
  temporalExtent: string | null;
  interactionFacts: string[];
  citationNumbers: number[];
  citationIds: number[];
}

export interface CuratedFactDto {
  factId: number;
  factText: string;
  publicationStatus: string;
  subjectType: string;
  subjectId: number;
  citationNumbers: number[];
  citationIds: number[];
}

export interface WikiLinkTarget {
  term: string;
  entityType: EntityType;
  id: number;
}

export interface SpeciesArticleDto {
  speciesId: number;
  scientificName: string;
  primaryCommonName: string | null;
  lifeStatus: string;
  genusId: number | null;
  genusName: string | null;
  createdAt: string;
  updatedAt: string;
  lineage: TaxonCrumb[];
  genusSiblings: SpeciesSummary[];
  commonNames: CommonNameDto[];
  occurrences: OccurrenceDto[];
  interactions: InteractionEdgeDto[];
  facts: CuratedFactDto[];
  collections: CollectionCard[];
  speciesCitationNumbers: number[];
  speciesCitationIds: number[];
  references: CitationRef[];
  autoLinkTargets: WikiLinkTarget[];
  primaryMedia?: SpeciesMediaItem | null;
  media?: SpeciesMediaItem[];
}

export interface NetworkNodeDto {
  speciesId: number;
  scientificName: string;
  commonName: string | null;
  lifeStatus: string;
  groupName: string;
  degree: number;
  hopDistance: number;
}

export interface NetworkLinkDto {
  interactionId: number;
  sourceSpeciesId: number;
  targetSpeciesId: number;
  relationshipType: string;
  evidenceStatus: string;
  ecosystemId: number | null;
  ecosystemName: string | null;
  intervalId: number | null;
  intervalName: string | null;
  factNote: string | null;
  sources: ReferenceSourceDto[];
}

export interface NetworkGraphDto {
  mode: string;
  focusSpeciesId: number | null;
  focusEcosystemId: number | null;
  nodes: NetworkNodeDto[];
  links: NetworkLinkDto[];
}

export interface RegionSummary {
  regionId: number;
  regionName: string;
  speciesCount: number;
  extinctCount: number;
  threatenedCount: number;
  ecosystemCount: number;
}

export interface HabitatMatrixCell {
  ecosystemId: number;
  regionId: number;
  speciesCount: number;
  confirmedCount: number;
  introducedCount: number;
  fossilCount: number;
}

export interface HabitatAtlasDto {
  ecosystems: EcosystemSummary[];
  regions: RegionSummary[];
  matrix: HabitatMatrixCell[];
}

export interface CoOccurringSpeciesDto {
  speciesId: number;
  scientificName: string;
  commonName: string | null;
  lifeStatus: string;
  ecosystemId: number;
  ecosystemName: string;
  regionId: number;
  regionName: string;
  intervalId: number;
  intervalName: string;
  occurrenceStatus: string;
}

export interface TaxonArticleDto {
  taxonId: number;
  parentTaxonId: number | null;
  taxonName: string;
  taxonomicRank: string;
  lineage: TaxonCrumb[];
  childTaxa: TaxonTreeNode[];
  memberSpecies: SpeciesSummary[];
  totalSubtreeSpecies: number;
  references: CitationRef[];
}

export interface EcosystemArticleDto {
  ecosystemId: number;
  ecosystemName: string;
  description: string | null;
  facts: CuratedFactDto[];
  regionsPresent: RegionSummary[];
  residentSpecies: SpeciesSummary[];
  foodWeb: NetworkGraphDto;
  references: CitationRef[];
}

export interface RegionArticleDto {
  regionId: number;
  regionName: string;
  ecosystemsPresent: EcosystemSummary[];
  occurrences: CoOccurringSpeciesDto[];
}

export interface IntervalSummary {
  intervalId: number;
  intervalName: string;
  temporalExtent: string;
  speciesCount: number;
  interactionCount: number;
}

export interface IntervalArticleDto {
  intervalId: number;
  intervalName: string;
  temporalExtent: string;
  activeEcosystems: EcosystemSummary[];
  occurrences: CoOccurringSpeciesDto[];
  interactions: InteractionEdgeDto[];
}

export interface CollectionArticleDto {
  collectionId: number;
  title: string;
  description: string | null;
  species: SpeciesSummary[];
  internalNetwork: NetworkGraphDto;
}

export interface LookupsDto {
  lifeStatuses: string[];
  taxonomicRanks: string[];
  relationshipTypes: string[];
  evidenceStatuses: string[];
  occurrenceStatuses: string[];
  publicationStatuses: string[];
  genera: TaxonCrumb[];
  allTaxa: TaxonCrumb[];
  ecosystems: EcosystemSummary[];
  regions: RegionSummary[];
  intervals: IntervalSummary[];
  collections: CollectionCard[];
}
