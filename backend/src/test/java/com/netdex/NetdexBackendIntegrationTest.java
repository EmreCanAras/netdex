package com.netdex;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("standalone")
class NetdexBackendIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void mainPageSearchAndPreviewsWorkAgainstSeedDatabase() throws Exception {
        mockMvc.perform(get("/api/home"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stats.speciesCount", greaterThanOrEqualTo(750)))
                .andExpect(jsonPath("$.stats.interactionCount", greaterThanOrEqualTo(1400)))
                .andExpect(jsonPath("$.featuredSpecies.scientificName", notNullValue()))
                .andExpect(jsonPath("$.dailyFacts.items", not(empty())))
                .andExpect(jsonPath("$.collections", hasSize(8)))
                .andExpect(jsonPath("$.ecosystems", hasSize(13)));

        mockMvc.perform(get("/api/search").param("q", "Tyrannosaurus"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].entityType", is("species")))
                .andExpect(jsonPath("$[0].title", is("Tyrannosaurus rex")));

        // Multilingual & diacritic-insensitive search (Turkish, Russian, ASCII-folded)
        mockMvc.perform(get("/api/search").param("q", "çita"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title", is("Acinonyx jubatus")));

        mockMvc.perform(get("/api/search").param("q", "тираннозавр"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title", is("Tyrannosaurus rex")));

        mockMvc.perform(get("/api/search").param("q", "tuylu mamut"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title", is("Mammuthus primigenius")));

        mockMvc.perform(get("/api/preview/species/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title", is("Tyrannosaurus rex")))
                .andExpect(jsonPath("$.italicTitle", is(true)))
                .andExpect(jsonPath("$.statusBadge", is("EXTINCT")));
    }

    @Test
    void speciesArticleNetworkTaxonomyAndHabitatAtlasWork() throws Exception {
        mockMvc.perform(get("/api/species/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scientificName", is("Tyrannosaurus rex")))
                .andExpect(jsonPath("$.lineage", not(empty())))
                .andExpect(jsonPath("$.occurrences", not(empty())))
                .andExpect(jsonPath("$.facts", not(empty())))
                .andExpect(jsonPath("$.references", not(empty())));

        mockMvc.perform(get("/api/network/species/1").param("hops", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nodes", not(empty())));

        mockMvc.perform(get("/api/taxa/roots"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].taxonName", is("Eukaryota")))
                .andExpect(jsonPath("$[0].subtreeSpeciesCount", greaterThanOrEqualTo(750)));

        mockMvc.perform(get("/api/habitats/atlas"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ecosystems", hasSize(13)))
                .andExpect(jsonPath("$.regions", hasSize(28)))
                .andExpect(jsonPath("$.matrix", not(empty())));
    }

    @Test
    void wikiContributionCrudEnforces3nfAndExclusiveArcs() throws Exception {
        // 1. Create a new species article
        String createBody = """
            {
              "scientificName": "Panthera spelaea",
              "genusId": 17,
              "lifeStatus": "EXTINCT",
              "initialCommonNameEn": "Eurasian Cave Lion",
              "initialLeadFact": "Panthera spelaea was a Pleistocene felid predator across mammoth steppe habitats.",
              "initialSourceId": 1
            }
            """;

        String resp = mockMvc.perform(post("/api/species")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.scientificName", is("Panthera spelaea")))
                .andExpect(jsonPath("$.primaryCommonName", is("Eurasian Cave Lion")))
                .andExpect(jsonPath("$.facts", hasSize(1)))
                .andReturn().getResponse().getContentAsString();

        long newSpeciesId = new ObjectMapper().readTree(resp).required("speciesId").asLong();

        // 2. Add an occurrence
        mockMvc.perform(post("/api/species/" + newSpeciesId + "/occurrences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {
                              "ecosystemId": 5,
                              "intervalId": 2,
                              "regionId": 3,
                              "occurrenceStatus": "CONFIRMED",
                              "citationSourceId": 5
                            }
                            """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.occurrenceId", greaterThan(0)));

        // Habitat and region filters must match the same occurrence on the atlas.
        mockMvc.perform(post("/api/species/" + newSpeciesId + "/occurrences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {
                              "ecosystemId": 3,
                              "intervalId": 2,
                              "regionId": 4,
                              "occurrenceStatus": "CONFIRMED",
                              "citationSourceId": 5
                            }
                            """))
                .andExpect(status().isCreated());
        mockMvc.perform(get("/api/species").param("q", "Panthera spelaea")
                        .param("ecosystemId", "3").param("regionId", "4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));
        mockMvc.perform(get("/api/species").param("q", "Panthera spelaea")
                        .param("ecosystemId", "5").param("regionId", "4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", empty()));

        // 3. Create an ecological interaction (Cave Lion predates Woolly Mammoth speciesId=2)
        mockMvc.perform(post("/api/interactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {
                              "sourceSpeciesId": %d,
                              "targetSpeciesId": 2,
                              "ecosystemId": 5,
                              "intervalId": 2,
                              "relationshipType": "PREDATION",
                              "evidenceStatus": "FOSSIL_EVIDENCE",
                              "interactionFactText": "Isotopic and cave art records indicate Pleistocene predation on juvenile mammoths.",
                              "citationSourceId": 5
                            }
                            """.formatted(newSpeciesId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.interactionId", greaterThan(0)));

        // 4. Reject self-loop interaction
        mockMvc.perform(post("/api/interactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {
                              "sourceSpeciesId": %d,
                              "targetSpeciesId": %d,
                              "relationshipType": "COMPETITION",
                              "evidenceStatus": "INFERRED"
                            }
                            """.formatted(newSpeciesId, newSpeciesId)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void allPortalsLookupsAndNicheQueriesWork() throws Exception {
        mockMvc.perform(get("/api/lookups"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.genera", not(empty())))
                .andExpect(jsonPath("$.ecosystems", hasSize(13)));

        mockMvc.perform(get("/api/species").param("taxonId", "2").param("sort", "interactions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", not(empty())));

        mockMvc.perform(get("/api/species/1/co-occurring"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/taxa/2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.taxonName", is("Animalia")))
                .andExpect(jsonPath("$.childTaxa", not(empty())));

        mockMvc.perform(get("/api/taxa/8/neighborhood"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", not(empty())));

        mockMvc.perform(get("/api/ecosystems/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ecosystemId", is(1)));

        mockMvc.perform(get("/api/regions/2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.regionId", is(2)));

        mockMvc.perform(get("/api/intervals/4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.intervalId", is(4)));

        mockMvc.perform(get("/api/collections/2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.species", not(empty())));

        mockMvc.perform(get("/api/network/global").param("maxEdges", "80"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nodes", not(empty())))
                .andExpect(jsonPath("$.links", not(empty())));

        mockMvc.perform(get("/api/habitats/niche").param("ecosystemId", "12").param("regionId", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", not(empty())));

        mockMvc.perform(get("/api/sources").param("q", "Catalogue"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", not(empty())));
    }
}
