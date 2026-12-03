package com.netdex.controller;

import com.netdex.dto.ContributionDtos.InteractionCreateRequest;
import com.netdex.dto.ContributionDtos.TaxonCreateRequest;
import com.netdex.dto.WikiDtos.*;
import com.netdex.repository.NetworkJdbcRepository;
import com.netdex.repository.TaxonomyJdbcRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class NetworkAndTaxonomyController {

    private final NetworkJdbcRepository networkRepo;
    private final TaxonomyJdbcRepository taxonomyRepo;

    public NetworkAndTaxonomyController(NetworkJdbcRepository networkRepo, TaxonomyJdbcRepository taxonomyRepo) {
        this.networkRepo = networkRepo;
        this.taxonomyRepo = taxonomyRepo;
    }

    // --- Ecological Network Endpoints ---
    @GetMapping("/network/species/{id}")
    public NetworkGraphDto getSpeciesEgoNetwork(
            @PathVariable long id,
            @RequestParam(defaultValue = "1") int hops,
            @RequestParam(required = false) String relationshipType,
            @RequestParam(required = false) String evidenceStatus,
            @RequestParam(required = false) Long ecosystemId
    ) {
        return networkRepo.getSpeciesEgoNetwork(id, hops, relationshipType, evidenceStatus, ecosystemId);
    }

    @GetMapping("/network/ecosystem/{id}")
    public NetworkGraphDto getEcosystemNetwork(
            @PathVariable long id,
            @RequestParam(required = false) String relationshipType,
            @RequestParam(required = false) String evidenceStatus
    ) {
        return networkRepo.getEcosystemNetwork(id, relationshipType, evidenceStatus);
    }

    @GetMapping("/network/global")
    public NetworkGraphDto getGlobalNetwork(
            @RequestParam(required = false) String relationshipType,
            @RequestParam(required = false) String evidenceStatus,
            @RequestParam(required = false) Long ecosystemId,
            @RequestParam(required = false) Long intervalId,
            @RequestParam(defaultValue = "140") int maxEdges
    ) {
        return networkRepo.getGlobalNetwork(relationshipType, evidenceStatus, ecosystemId, intervalId, maxEdges);
    }

    @PostMapping("/interactions")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Long> createInteraction(@Valid @RequestBody InteractionCreateRequest req) {
        long id = networkRepo.createInteraction(req);
        return Map.of("interactionId", id);
    }

    @DeleteMapping("/interactions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteInteraction(@PathVariable long id) {
        networkRepo.deleteInteraction(id);
    }

    // --- Taxonomy & Clade Tree Endpoints ---
    @GetMapping("/taxa/roots")
    public List<TaxonTreeNode> getRootTaxa() {
        return taxonomyRepo.getRootNodes();
    }

    @GetMapping("/taxa/{id}/children")
    public List<TaxonTreeNode> getChildTaxa(@PathVariable long id) {
        return taxonomyRepo.getChildNodes(id);
    }

    @GetMapping("/taxa/{id}/neighborhood")
    public List<TaxonTreeNode> getExpandedNeighborhood(@PathVariable long id) {
        return taxonomyRepo.getExpandedNeighborhood(id);
    }

    @GetMapping("/taxa/{id}")
    public TaxonArticleDto getTaxonArticle(@PathVariable long id) {
        return taxonomyRepo.getTaxonArticle(id);
    }

    @PostMapping("/taxa")
    @ResponseStatus(HttpStatus.CREATED)
    public TaxonCrumb createTaxon(@Valid @RequestBody TaxonCreateRequest req) {
        return taxonomyRepo.createTaxon(req);
    }
}
