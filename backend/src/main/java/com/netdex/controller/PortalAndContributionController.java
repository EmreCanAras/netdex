package com.netdex.controller;

import com.netdex.dto.ContributionDtos.*;
import com.netdex.dto.WikiDtos.*;
import com.netdex.repository.ContributionJdbcRepository;
import com.netdex.repository.PortalJdbcRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class PortalAndContributionController {

    private final PortalJdbcRepository portalRepo;
    private final ContributionJdbcRepository contributionRepo;

    public PortalAndContributionController(
            PortalJdbcRepository portalRepo,
            ContributionJdbcRepository contributionRepo
    ) {
        this.portalRepo = portalRepo;
        this.contributionRepo = contributionRepo;
    }

    // --- Habitat Atlas & Portal Wiki Pages ---
    @GetMapping("/habitats/atlas")
    public HabitatAtlasDto getHabitatAtlas() {
        return portalRepo.getHabitatAtlas();
    }

    @GetMapping("/habitats/niche")
    public List<CoOccurringSpeciesDto> getNicheOccurrences(
            @RequestParam(required = false) Long ecosystemId,
            @RequestParam(required = false) Long regionId,
            @RequestParam(required = false) String occurrenceStatus
    ) {
        return portalRepo.getNicheOccurrences(ecosystemId, regionId, occurrenceStatus);
    }

    @GetMapping("/ecosystems/{id}")
    public EcosystemArticleDto getEcosystemArticle(@PathVariable long id) {
        return portalRepo.getEcosystemArticle(id);
    }

    @GetMapping("/regions/{id}")
    public RegionArticleDto getRegionArticle(@PathVariable long id) {
        return portalRepo.getRegionArticle(id);
    }

    @GetMapping("/intervals/{id}")
    public IntervalArticleDto getIntervalArticle(@PathVariable long id) {
        return portalRepo.getIntervalArticle(id);
    }

    @GetMapping("/collections/{id}")
    public CollectionArticleDto getCollectionArticle(@PathVariable long id) {
        return portalRepo.getCollectionArticle(id);
    }

    // --- Curated Facts, Citations & Reference Sources (3NF + Exclusive Arcs) ---
    @GetMapping("/sources")
    public List<ReferenceSourceDto> searchSources(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "40") int limit
    ) {
        return contributionRepo.searchReferenceSources(q, limit);
    }

    @PostMapping("/sources")
    @ResponseStatus(HttpStatus.CREATED)
    public ReferenceSourceDto createSource(@Valid @RequestBody ReferenceSourceCreateRequest req) {
        return contributionRepo.createReferenceSource(req);
    }

    @PostMapping("/citations")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Long> attachCitation(@Valid @RequestBody CitationAttachRequest req) {
        long id = contributionRepo.attachCitation(req);
        return Map.of("citationId", id);
    }

    @DeleteMapping("/citations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCitation(@PathVariable long id) {
        contributionRepo.deleteCitation(id);
    }

    @PostMapping("/facts")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Long> createFact(@Valid @RequestBody FactCreateRequest req) {
        long id = contributionRepo.createFact(req);
        return Map.of("factId", id);
    }

    @PutMapping("/facts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateFact(@PathVariable long id, @Valid @RequestBody FactUpdateRequest req) {
        contributionRepo.updateFact(id, req);
    }

    @DeleteMapping("/facts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteFact(@PathVariable long id) {
        contributionRepo.deleteFact(id);
    }

    @PostMapping("/daily-facts/schedule")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Long> scheduleDailyFact(@Valid @RequestBody DailyFactScheduleRequest req) {
        long selectionId = contributionRepo.scheduleDailyFact(req);
        return Map.of("selectionId", selectionId);
    }
}
