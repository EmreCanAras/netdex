package com.netdex.controller;

import com.netdex.dto.ContributionDtos.*;
import com.netdex.dto.WikiDtos.*;
import com.netdex.repository.SpeciesJdbcRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/species")
public class SpeciesController {

    private final SpeciesJdbcRepository speciesRepo;

    public SpeciesController(SpeciesJdbcRepository speciesRepo) {
        this.speciesRepo = speciesRepo;
    }

    @GetMapping
    public List<SpeciesSummary> listSpecies(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String lifeStatus,
            @RequestParam(required = false) Long taxonId,
            @RequestParam(required = false) Long ecosystemId,
            @RequestParam(required = false) Long regionId,
            @RequestParam(required = false) Long intervalId,
            @RequestParam(required = false) Long collectionId,
            @RequestParam(defaultValue = "scientific") String sort,
            @RequestParam(defaultValue = "60") int limit,
            @RequestParam(defaultValue = "0") int offset
    ) {
        return speciesRepo.listSpecies(
                q, lifeStatus, taxonId, ecosystemId, regionId, intervalId, collectionId, sort, limit, offset
        );
    }

    @GetMapping("/{id}")
    public SpeciesArticleDto getSpeciesArticle(@PathVariable long id) {
        return speciesRepo.getSpeciesArticle(id);
    }

    @GetMapping("/{id}/co-occurring")
    public List<CoOccurringSpeciesDto> getCoOccurring(
            @PathVariable long id,
            @RequestParam(required = false) Long ecosystemId,
            @RequestParam(required = false) Long regionId,
            @RequestParam(defaultValue = "40") int limit
    ) {
        return speciesRepo.getCoOccurringSpecies(id, ecosystemId, regionId, limit);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SpeciesArticleDto createSpecies(@Valid @RequestBody SpeciesUpsertRequest req) {
        long speciesId = speciesRepo.createSpecies(req);
        return speciesRepo.getSpeciesArticle(speciesId);
    }

    @PutMapping("/{id}")
    public SpeciesArticleDto updateSpecies(
            @PathVariable long id,
            @Valid @RequestBody SpeciesUpsertRequest req
    ) {
        speciesRepo.updateSpecies(id, req);
        return speciesRepo.getSpeciesArticle(id);
    }

    @PostMapping("/{id}/common-names")
    @ResponseStatus(HttpStatus.CREATED)
    public CommonNameDto addCommonName(
            @PathVariable long id,
            @Valid @RequestBody CommonNameCreateRequest req
    ) {
        return speciesRepo.addCommonName(id, req);
    }

    @DeleteMapping("/{id}/common-names/{commonNameId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCommonName(
            @PathVariable long id,
            @PathVariable long commonNameId
    ) {
        speciesRepo.deleteCommonName(id, commonNameId);
    }

    @PostMapping("/{id}/occurrences")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Long> addOccurrence(
            @PathVariable long id,
            @Valid @RequestBody OccurrenceCreateRequest req
    ) {
        long occId = speciesRepo.addOccurrence(id, req);
        return Map.of("occurrenceId", occId);
    }

    @DeleteMapping("/{id}/occurrences/{occurrenceId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteOccurrence(
            @PathVariable long id,
            @PathVariable long occurrenceId
    ) {
        speciesRepo.deleteOccurrence(id, occurrenceId);
    }

    @PostMapping("/{id}/collections/{collectionId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addCollectionMembership(
            @PathVariable long id,
            @PathVariable long collectionId
    ) {
        speciesRepo.addCollectionMembership(id, collectionId);
    }

    @DeleteMapping("/{id}/collections/{collectionId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeCollectionMembership(
            @PathVariable long id,
            @PathVariable long collectionId
    ) {
        speciesRepo.removeCollectionMembership(id, collectionId);
    }
}
