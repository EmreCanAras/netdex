package com.netdex.dto;

import java.util.List;

public final class WikiDtos {

    private WikiDtos() {}

    // --- Global Stats & Main Page ---
    public record DbStats(
            long speciesCount,
            long extantOrAssessedCount,
            long extinctCount,
            long taxonCount,
            long interactionCount,
            long occurrenceCount,
            long ecosystemCount,
            long regionCount,
            long intervalCount,
            long collectionCount,
            long factCount,
            long citationCount,
            long referenceSourceCount
    ) {}

    public record SpeciesMediaItem(
            long mediaId,
            String imageUrl,
            String thumbUrl,
            String mediaRole,
            String caption,
            String attribution,
            String licenseCode,
            String sourceUrl,
            String sourceProvider,
            Integer widthPx,
            Integer heightPx,
            boolean isPrimary
    ) {}

    public record SpeciesSummary(
            long speciesId,
            String scientificName,
            String primaryCommonName,
            String lifeStatus,
            Long genusId,
            String genusName,
            String parentTaxonName,
            String parentTaxonomicRank,
            String snippet,
            int interactionCount,
            int occurrenceCount,
            String primaryThumbUrl
    ) {}

    public record DailyFactEntry(
            long factId,
            int displayOrder,
            String factText,
            String subjectType,   // SPECIES, ECOSYSTEM, INTERACTION
            Long subjectId,
            String subjectTitle,
            String subjectSubtitle
    ) {}

    public record DailyFactSelectionView(
            Long selectionId,
            String publicationDate,
            String publicationStatus,
            List<DailyFactEntry> items,
            List<String> availableDates
    ) {}

    public record CollectionCard(
            long collectionId,
            String title,
            String description,
            long speciesCount
    ) {}

    public record EcosystemSummary(
            long ecosystemId,
            String ecosystemName,
            String description,
            long speciesCount,
            long interactionCount
    ) {}

    public record MainPageDto(
            DbStats stats,
            SpeciesSummary featuredSpecies,
            List<SpeciesSummary> spotlightSpecies,
            DailyFactSelectionView dailyFacts,
            List<CollectionCard> collections,
            List<EcosystemSummary> ecosystems
    ) {}

    // --- Search & Wikipedia Hover Previews ---
    public record SearchResultItem(
            String entityType,   // species, taxon, ecosystem, region, interval, collection
            long id,
            String title,
            String subtitle,
            String badge,
            String snippet
    ) {}

    public record EntityPreviewDto(
            String entityType,
            long id,
            String title,
            boolean italicTitle,
            String subtitle,
            String statusBadge,
            String taxonomyBreadcrumb,
            String extract,
            List<String> metaPills
    ) {}

    // --- Citations & References ---
    public record CitationRef(
            long citationId,
            long sourceId,
            int refNumber,
            String title,
            String citationDetails,
            String targetType,
            long targetId
    ) {}

    public record ReferenceSourceDto(
            long sourceId,
            String title,
            String citationDetails,
            long usageCount
    ) {}

    // --- Taxonomy & Clade Tree ---
    public record TaxonCrumb(
            long taxonId,
            Long parentTaxonId,
            String taxonName,
            String taxonomicRank,
            int depth
    ) {}

    public record TaxonTreeNode(
            long taxonId,
            Long parentTaxonId,
            String taxonName,
            String taxonomicRank,
            long childTaxonCount,
            long directSpeciesCount,
            long subtreeSpeciesCount,
            long subtreeExtinctCount
    ) {}

    // --- Species Full Wiki Article ---
    public record CommonNameDto(
            long commonNameId,
            String commonName,
            String language
    ) {}

    public record OccurrenceDto(
            long occurrenceId,
            long ecosystemId,
            String ecosystemName,
            long intervalId,
            String intervalName,
            String temporalExtent,
            long regionId,
            String regionName,
            String occurrenceStatus,
            List<Integer> citationNumbers,
            List<Long> citationIds
    ) {}

    public record InteractionEdgeDto(
            long interactionId,
            String direction,          // OUTGOING (this -> target) or INCOMING (source -> this)
            long sourceSpeciesId,
            String sourceScientificName,
            String sourceCommonName,
            String sourceLifeStatus,
            long targetSpeciesId,
            String targetScientificName,
            String targetCommonName,
            String targetLifeStatus,
            String relationshipType,
            String evidenceStatus,
            Long ecosystemId,
            String ecosystemName,
            Long intervalId,
            String intervalName,
            String temporalExtent,
            List<String> interactionFacts,
            List<Integer> citationNumbers,
            List<Long> citationIds
    ) {}

    public record CuratedFactDto(
            long factId,
            String factText,
            String publicationStatus,
            String subjectType,
            long subjectId,
            List<Integer> citationNumbers,
            List<Long> citationIds
    ) {}

    public record WikiLinkTarget(
            String term,
            String entityType,
            long id
    ) {}

    public record SpeciesArticleDto(
            long speciesId,
            String scientificName,
            String primaryCommonName,
            String lifeStatus,
            Long genusId,
            String genusName,
            String createdAt,
            String updatedAt,
            List<TaxonCrumb> lineage,
            List<SpeciesSummary> genusSiblings,
            List<CommonNameDto> commonNames,
            List<OccurrenceDto> occurrences,
            List<InteractionEdgeDto> interactions,
            List<CuratedFactDto> facts,
            List<CollectionCard> collections,
            List<Integer> speciesCitationNumbers,
            List<Long> speciesCitationIds,
            List<CitationRef> references,
            List<WikiLinkTarget> autoLinkTargets,
            SpeciesMediaItem primaryMedia,
            List<SpeciesMediaItem> media
    ) {}

    // --- Interactive Ecological Network Graph ---
    public record NetworkNodeDto(
            long speciesId,
            String scientificName,
            String commonName,
            String lifeStatus,
            String groupName,
            int degree,
            int hopDistance
    ) {}

    public record NetworkLinkDto(
            long interactionId,
            long sourceSpeciesId,
            long targetSpeciesId,
            String relationshipType,
            String evidenceStatus,
            Long ecosystemId,
            String ecosystemName,
            Long intervalId,
            String intervalName,
            String factNote,
            List<ReferenceSourceDto> sources
    ) {}

    public record NetworkGraphDto(
            String mode,
            Long focusSpeciesId,
            Long focusEcosystemId,
            List<NetworkNodeDto> nodes,
            List<NetworkLinkDto> links
    ) {}

    // --- Habitat & Biogeographic Atlas ---
    public record RegionSummary(
            long regionId,
            String regionName,
            long speciesCount,
            long extinctCount,
            long threatenedCount,
            long ecosystemCount
    ) {}

    public record HabitatMatrixCell(
            long ecosystemId,
            long regionId,
            long speciesCount,
            long confirmedCount,
            long introducedCount,
            long fossilCount
    ) {}

    public record HabitatAtlasDto(
            List<EcosystemSummary> ecosystems,
            List<RegionSummary> regions,
            List<HabitatMatrixCell> matrix
    ) {}

    public record CoOccurringSpeciesDto(
            long speciesId,
            String scientificName,
            String commonName,
            String lifeStatus,
            long ecosystemId,
            String ecosystemName,
            long regionId,
            String regionName,
            long intervalId,
            String intervalName,
            String occurrenceStatus
    ) {}

    // --- Portal / Entity Wiki Pages ---
    public record TaxonArticleDto(
            long taxonId,
            Long parentTaxonId,
            String taxonName,
            String taxonomicRank,
            List<TaxonCrumb> lineage,
            List<TaxonTreeNode> childTaxa,
            List<SpeciesSummary> memberSpecies,
            long totalSubtreeSpecies,
            List<CitationRef> references
    ) {}

    public record EcosystemArticleDto(
            long ecosystemId,
            String ecosystemName,
            String description,
            List<CuratedFactDto> facts,
            List<RegionSummary> regionsPresent,
            List<SpeciesSummary> residentSpecies,
            NetworkGraphDto foodWeb,
            List<CitationRef> references
    ) {}

    public record RegionArticleDto(
            long regionId,
            String regionName,
            List<EcosystemSummary> ecosystemsPresent,
            List<CoOccurringSpeciesDto> occurrences
    ) {}

    public record IntervalSummary(
            long intervalId,
            String intervalName,
            String temporalExtent,
            long speciesCount,
            long interactionCount
    ) {}

    public record IntervalArticleDto(
            long intervalId,
            String intervalName,
            String temporalExtent,
            List<EcosystemSummary> activeEcosystems,
            List<CoOccurringSpeciesDto> occurrences,
            List<InteractionEdgeDto> interactions
    ) {}

    public record CollectionArticleDto(
            long collectionId,
            String title,
            String description,
            List<SpeciesSummary> species,
            NetworkGraphDto internalNetwork
    ) {}

    // --- Lookups for Forms & Filters ---
    public record LookupsDto(
            List<String> lifeStatuses,
            List<String> taxonomicRanks,
            List<String> relationshipTypes,
            List<String> evidenceStatuses,
            List<String> occurrenceStatuses,
            List<String> publicationStatuses,
            List<TaxonCrumb> genera,
            List<TaxonCrumb> allTaxa,
            List<EcosystemSummary> ecosystems,
            List<RegionSummary> regions,
            List<IntervalSummary> intervals,
            List<CollectionCard> collections
    ) {}
}
