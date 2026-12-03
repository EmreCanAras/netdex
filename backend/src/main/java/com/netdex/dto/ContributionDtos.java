package com.netdex.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class ContributionDtos {

    private ContributionDtos() {}

    public record SpeciesUpsertRequest(
            @NotBlank @Size(max = 255) String scientificName,
            Long genusId,
            @NotBlank String lifeStatus,
            String initialCommonNameEn,
            String initialLeadFact,
            Long initialSourceId
    ) {}

    public record CommonNameCreateRequest(
            @NotBlank @Size(max = 200) String commonName,
            @NotBlank @Size(max = 50) String language
    ) {}

    public record OccurrenceCreateRequest(
            @NotNull Long ecosystemId,
            @NotNull Long intervalId,
            @NotNull Long regionId,
            @NotBlank String occurrenceStatus,
            Long citationSourceId
    ) {}

    public record InteractionCreateRequest(
            @NotNull Long sourceSpeciesId,
            @NotNull Long targetSpeciesId,
            Long ecosystemId,
            Long intervalId,
            @NotBlank String relationshipType,
            @NotBlank String evidenceStatus,
            String interactionFactText,
            Long citationSourceId
    ) {}

    public record FactCreateRequest(
            @NotBlank String factText,
            @NotBlank String publicationStatus,
            @NotBlank String subjectType, // SPECIES, ECOSYSTEM, INTERACTION
            @NotNull Long subjectId,
            Long citationSourceId
    ) {}

    public record FactUpdateRequest(
            @NotBlank String factText,
            @NotBlank String publicationStatus
    ) {}

    public record ReferenceSourceCreateRequest(
            @NotBlank @Size(max = 500) String title,
            @NotBlank String citationDetails
    ) {}

    public record CitationAttachRequest(
            @NotNull Long sourceId,
            @NotBlank String targetType, // TAXON, SPECIES, ECOSYSTEM, INTERACTION, OCCURRENCE, FACT
            @NotNull Long targetId
    ) {}

    public record TaxonCreateRequest(
            Long parentTaxonId,
            @NotBlank @Size(max = 150) String taxonName,
            @NotBlank String taxonomicRank
    ) {}

    public record DailyFactScheduleRequest(
            @NotBlank String publicationDate, // YYYY-MM-DD
            @NotNull Long factId,
            Integer displayOrder
    ) {}
}
