package com.netdex.controller;

import com.netdex.dto.WikiDtos.*;
import com.netdex.repository.WikiHomeJdbcRepository;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class WikiMainController {

    private final WikiHomeJdbcRepository homeRepo;

    public WikiMainController(WikiHomeJdbcRepository homeRepo) {
        this.homeRepo = homeRepo;
    }

    @GetMapping("/home")
    public MainPageDto getHome(
            @RequestParam(required = false) Long featuredSpeciesId,
            @RequestParam(required = false) String date
    ) {
        return new MainPageDto(
                homeRepo.getDbStats(),
                homeRepo.getFeaturedSpecies(featuredSpeciesId),
                homeRepo.getSpotlightSpecies(8),
                homeRepo.getDailyFacts(date),
                homeRepo.getAllCollections(),
                homeRepo.getAllEcosystemSummaries()
        );
    }

    @GetMapping("/daily-facts")
    public DailyFactSelectionView getDailyFacts(@RequestParam(required = false) String date) {
        return homeRepo.getDailyFacts(date);
    }

    @GetMapping("/search")
    public List<SearchResultItem> search(
            @RequestParam("q") String q,
            @RequestParam(required = false) String type,
            @RequestParam(defaultValue = "15") int limit
    ) {
        return homeRepo.globalSearch(q, type, Math.min(Math.max(limit, 1), 50));
    }

    @GetMapping("/preview/{entityType}/{id}")
    public EntityPreviewDto getPreview(
            @PathVariable String entityType,
            @PathVariable long id
    ) {
        return homeRepo.getEntityPreview(entityType, id);
    }

    @GetMapping("/random/species")
    public Map<String, Long> getRandomSpecies() {
        return Map.of("speciesId", homeRepo.getRandomSpeciesId());
    }

    @GetMapping("/lookups")
    public LookupsDto getLookups() {
        return homeRepo.getLookups();
    }
}
