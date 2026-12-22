package com.netdex;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "netdex.sql-log-dir=target/test-logs")
@AutoConfigureMockMvc
@ActiveProfiles("standalone")
class WikiRoutinesIntegrationTest {

    @Autowired private MockMvc mvc;
    @Autowired private JdbcClient jdbc;
    @Autowired private ObjectMapper json;

    private long createCitedFact() throws Exception {
        String response = mvc.perform(post("/api/facts").contentType(MediaType.APPLICATION_JSON).content("""
                {"factText":"A field observation", "publicationStatus":"published",
                 "subjectType":"ecosystem", "subjectId":1, "citationSourceId":1}
                """))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(response).required("factId").asLong();
    }

    @Test
    @Transactional
    void createsCitedFactAndReordersItOnTheSameDay() throws Exception {
        long factId = createCitedFact();
        assertThat(jdbc.sql("""
                SELECT f.publication_status FROM interesting_facts f
                JOIN fact_subjects s USING (fact_id)
                JOIN entity_citations c USING (fact_id)
                WHERE f.fact_id = ? AND s.ecosystem_id = 1 AND c.source_id = 1
                """).param(factId).query(String.class).single()).isEqualTo("PUBLISHED");

        long selectionId = schedule(factId, 1);
        assertThat(schedule(factId, 3)).isEqualTo(selectionId);
        mvc.perform(get("/api/daily-facts").param("date", "2099-05-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].displayOrder").value(3))
                .andExpect(jsonPath("$.items[0].factText").value("A field observation"))
                .andExpect(jsonPath("$.items[0].subjectType").value("ECOSYSTEM"));
    }

    @Test
    @Transactional
    void deletingFactCascadesToItsSubjectCitationAndDailyItemOnly() throws Exception {
        long factId = createCitedFact();
        long otherId = createCitedFact();
        schedule(factId, 1);
        schedule(otherId, 2);
        assertFactLinks(factId, 1);

        mvc.perform(delete("/api/facts/{id}", factId)).andExpect(status().isNoContent());

        assertFactLinks(factId, 0);
        assertFactLinks(otherId, 1);
        mvc.perform(get("/api/daily-facts").param("date", "2099-05-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].factId").value(otherId));
    }

    private void assertFactLinks(long id, int count) {
        for (String table : List.of("fact_subjects", "entity_citations", "daily_fact_items")) {
            assertThat(jdbc.sql("SELECT count(*) FROM " + table + " WHERE fact_id = ?")
                    .param(id).query(Integer.class).single()).as(table).isEqualTo(count);
        }
    }

    @Test
    @Transactional
    void withdrawingFactsHidesThemAndRemovesEmptyDatesFromTheHomepage() throws Exception {
        long first = createCitedFact();
        long second = createCitedFact();
        schedule(first, 1);
        schedule(second, 2);
        mvc.perform(put("/api/facts/{id}", first).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"factText":"Pending edits", "publicationStatus":"DRAFT"}
                                """)).andExpect(status().isNoContent());
        mvc.perform(get("/api/daily-facts").param("date", "2099-05-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].factId").value(second));

        mvc.perform(put("/api/facts/{id}", second).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"factText":"Retired observation", "publicationStatus":"ARCHIVED"}
                                """)).andExpect(status().isNoContent());
        mvc.perform(get("/api/home").param("date", "2099-05-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dailyFacts.items.length()").value(0))
                .andExpect(jsonPath("$.dailyFacts.availableDates", not(hasItem("2099-05-01"))));
    }

    @Test
    @Transactional
    void archivedEditionCannotBeRetrievedByDate() throws Exception {
        long selectionId = schedule(createCitedFact(), 1);
        jdbc.sql("UPDATE daily_fact_selections SET publication_status = 'ARCHIVED' WHERE selection_id = ?")
                .param(selectionId).update();
        mvc.perform(get("/api/daily-facts").param("date", "2099-05-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(0))
                .andExpect(jsonPath("$.availableDates", not(hasItem("2099-05-01"))));
    }

    private long schedule(long factId, int order) throws Exception {
        String response = mvc.perform(post("/api/daily-facts/schedule")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                        {"publicationDate":"2099-05-01", "factId":%d, "displayOrder":%d}
                        """.formatted(factId, order)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(response).required("selectionId").asLong();
    }

    @Test
    void invalidForeignKeysLeaveNoPartialFactOrDailySelection() throws Exception {
        mvc.perform(post("/api/facts").contentType(MediaType.APPLICATION_JSON).content("""
                {"factText":"Rollback marker", "publicationStatus":"PUBLISHED",
                 "subjectType":"SPECIES", "subjectId":1, "citationSourceId":-1}
                """)).andExpect(status().isBadRequest());
        assertThat(jdbc.sql("SELECT count(*) FROM interesting_facts WHERE fact_text = ?")
                .param("Rollback marker").query(Long.class).single()).isZero();

        mvc.perform(post("/api/daily-facts/schedule").contentType(MediaType.APPLICATION_JSON).content("""
                {"publicationDate":"2099-05-02", "factId":-1, "displayOrder":1}
                """)).andExpect(status().isBadRequest());
        assertThat(jdbc.sql("SELECT count(*) FROM daily_fact_selections WHERE publication_date = DATE '2099-05-02'")
                .query(Long.class).single()).isZero();
    }

    @Test
    @Transactional
    void preventsIndirectTaxonomyCycles() {
        long root = insertTaxon("Test root", null);
        long branch = insertTaxon("Test branch", root);
        long leaf = insertTaxon("Test leaf", branch);
        assertThatThrownBy(() -> jdbc.sql("UPDATE taxonomic_groups SET parent_taxon_id = ? WHERE taxon_id = ?")
                .param(leaf).param(root).update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("own ancestor");
    }

    private long insertTaxon(String name, Long parentId) {
        return jdbc.sql("""
                INSERT INTO taxonomic_groups (taxon_name, parent_taxon_id, taxonomic_rank)
                VALUES (?, ?, 'CLADE') RETURNING taxon_id
                """).param(name).param(parentId).query(Long.class).single();
    }

    @Test
    @Transactional
    void commonNameNormalizationPrecedesUniquenessCheckAndIsReturnedByApi() throws Exception {
        mvc.perform(post("/api/species/1/common-names").contentType(MediaType.APPLICATION_JSON).content("""
                {"commonName":"  Örnek   İsim  ", "language":" TR "}
                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.commonName").value("Örnek İsim"))
                .andExpect(jsonPath("$.language").value("tr"));

        mvc.perform(post("/api/species/1/common-names").contentType(MediaType.APPLICATION_JSON).content("""
                {"commonName":"Örnek İsim", "language":"tr"}
                """)).andExpect(status().isConflict());
    }

    @Test
    @Transactional
    void editingACommonNameAlsoRefreshesItsTimestamp() {
        long id = jdbc.sql("""
                INSERT INTO species_common_names (species_id, common_name, language, updated_at)
                VALUES (1, 'Example name', 'en', '2000-01-01') RETURNING common_name_id
                """).query(Long.class).single();
        assertThat(jdbc.sql("""
                UPDATE species_common_names SET common_name = '  New   name ', language = ' EN '
                WHERE common_name_id = ?
                RETURNING common_name = 'New name' AND language = 'en' AND updated_at = CURRENT_TIMESTAMP
                """).param(id).query(Boolean.class).single()).isTrue();
    }

    @Test
    void logsSingleLineUtcSqlWithoutBoundValues() throws Exception {
        String input = "private test search";
        assertThat(jdbc.sql("SELECT CAST(? AS text)\nAS log_probe").param(input)
                .query(String.class).single()).isEqualTo(input);
        List<String> lines = Files.readAllLines(Path.of("target/test-logs/sql.log"));
        assertThat(lines.get(lines.size() - 1))
                .matches("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z .*")
                .contains("SELECT CAST(? AS text) AS log_probe")
                .doesNotContain(input);
    }
}
