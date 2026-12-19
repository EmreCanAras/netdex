package com.netdex.repository;

import com.netdex.dto.WikiDtos.*;
import com.netdex.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Repository
public class WikiHomeJdbcRepository {

    private final JdbcClient jdbc;

    public WikiHomeJdbcRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public DbStats getDbStats() {
        String sql = """
            SELECT
                (SELECT COUNT(*) FROM animal_species) AS species_count,
                (SELECT COUNT(*) FROM animal_species WHERE life_status <> 'EXTINCT') AS extant_count,
                (SELECT COUNT(*) FROM animal_species WHERE life_status = 'EXTINCT') AS extinct_count,
                (SELECT COUNT(*) FROM taxonomic_groups) AS taxon_count,
                (SELECT COUNT(*) FROM ecological_interactions) AS interaction_count,
                (SELECT COUNT(*) FROM species_occurrences) AS occurrence_count,
                (SELECT COUNT(*) FROM ecosystems) AS ecosystem_count,
                (SELECT COUNT(*) FROM geographic_regions) AS region_count,
                (SELECT COUNT(*) FROM time_intervals) AS interval_count,
                (SELECT COUNT(*) FROM thematic_collections) AS collection_count,
                (SELECT COUNT(*) FROM interesting_facts WHERE publication_status = 'PUBLISHED') AS fact_count,
                (SELECT COUNT(*) FROM entity_citations) AS citation_count,
                (SELECT COUNT(*) FROM reference_sources) AS source_count
            """;
        return jdbc.sql(sql).query((rs, rowNum) -> new DbStats(
                rs.getLong("species_count"),
                rs.getLong("extant_count"),
                rs.getLong("extinct_count"),
                rs.getLong("taxon_count"),
                rs.getLong("interaction_count"),
                rs.getLong("occurrence_count"),
                rs.getLong("ecosystem_count"),
                rs.getLong("region_count"),
                rs.getLong("interval_count"),
                rs.getLong("collection_count"),
                rs.getLong("fact_count"),
                rs.getLong("citation_count"),
                rs.getLong("source_count")
        )).single();
    }

    public SpeciesSummary getFeaturedSpecies(Long speciesId) {
        String sql = """
            WITH target AS (
                SELECT s.species_id
                FROM animal_species s
                WHERE (:speciesId::BIGINT IS NOT NULL AND s.species_id = :speciesId::BIGINT)
                   OR (:speciesId::BIGINT IS NULL)
                ORDER BY
                    CASE WHEN :speciesId::BIGINT IS NOT NULL THEN 0 ELSE 1 END,
                    (SELECT COUNT(*) FROM ecological_interactions ei
                     WHERE ei.source_species_id = s.species_id OR ei.target_species_id = s.species_id) DESC,
                    s.species_id ASC
                LIMIT 1
            )
            SELECT
                v.species_id,
                v.scientific_name,
                COALESCE(
                    (SELECT scn.common_name FROM species_common_names scn
                     WHERE scn.species_id = v.species_id AND scn.language = 'en'
                     ORDER BY scn.common_name_id LIMIT 1),
                    (SELECT scn.common_name FROM species_common_names scn
                     WHERE scn.species_id = v.species_id
                     ORDER BY scn.common_name_id LIMIT 1)
                ) AS primary_common_name,
                v.life_status,
                v.genus_id,
                v.genus_name,
                v.parent_taxon_name,
                v.parent_taxonomic_rank,
                COALESCE(
                    (SELECT f.fact_text FROM interesting_facts f
                     JOIN fact_subjects fs ON fs.fact_id = f.fact_id
                     WHERE fs.species_id = v.species_id AND f.publication_status = 'PUBLISHED'
                     ORDER BY f.fact_id LIMIT 1),
                    'Documented species within Kingdom Animalia.'
                ) AS snippet,
                (SELECT COUNT(*)::INT FROM ecological_interactions ei
                 WHERE ei.source_species_id = v.species_id OR ei.target_species_id = v.species_id) AS interaction_count,
                (SELECT COUNT(*)::INT FROM species_occurrences so
                 WHERE so.species_id = v.species_id) AS occurrence_count,
                pm.thumb_url AS primary_thumb_url
            FROM v_species_full_profile v
            JOIN target t ON t.species_id = v.species_id
            LEFT JOIN v_species_primary_media pm ON pm.species_id = v.species_id
            """;
        return jdbc.sql(sql)
                .param("speciesId", speciesId)
                .query(this::mapSpeciesSummary)
                .optional()
                .orElse(null);
    }

    public List<SpeciesSummary> getSpotlightSpecies(int limit) {
        // Curated mix of rich extant & prehistoric species with interactions and occurrences
        String sql = """
            SELECT
                v.species_id,
                v.scientific_name,
                COALESCE(
                    (SELECT scn.common_name FROM species_common_names scn
                     WHERE scn.species_id = v.species_id AND scn.language = 'en'
                     ORDER BY scn.common_name_id LIMIT 1),
                    (SELECT scn.common_name FROM species_common_names scn
                     WHERE scn.species_id = v.species_id
                     ORDER BY scn.common_name_id LIMIT 1)
                ) AS primary_common_name,
                v.life_status,
                v.genus_id,
                v.genus_name,
                v.parent_taxon_name,
                v.parent_taxonomic_rank,
                COALESCE(
                    (SELECT f.fact_text FROM interesting_facts f
                     JOIN fact_subjects fs ON fs.fact_id = f.fact_id
                     WHERE fs.species_id = v.species_id AND f.publication_status = 'PUBLISHED'
                     ORDER BY f.fact_id LIMIT 1),
                    ''
                ) AS snippet,
                (SELECT COUNT(*)::INT FROM ecological_interactions ei
                 WHERE ei.source_species_id = v.species_id OR ei.target_species_id = v.species_id) AS interaction_count,
                (SELECT COUNT(*)::INT FROM species_occurrences so
                 WHERE so.species_id = v.species_id) AS occurrence_count,
                pm.thumb_url AS primary_thumb_url
            FROM v_species_full_profile v
            LEFT JOIN v_species_primary_media pm ON pm.species_id = v.species_id
            WHERE v.species_id IN (
                (SELECT species_id FROM animal_species WHERE life_status = 'EXTINCT' ORDER BY species_id LIMIT 3)
                UNION
                (SELECT s.species_id FROM animal_species s
                 WHERE s.life_status IN ('CRITICALLY_ENDANGERED', 'ENDANGERED', 'VULNERABLE')
                 ORDER BY (SELECT COUNT(*) FROM ecological_interactions ei
                           WHERE ei.source_species_id = s.species_id OR ei.target_species_id = s.species_id) DESC,
                          s.species_id
                 LIMIT 3)
                UNION
                (SELECT s.species_id FROM animal_species s
                 WHERE s.life_status = 'LEAST_CONCERN'
                 ORDER BY (SELECT COUNT(*) FROM ecological_interactions ei
                           WHERE ei.source_species_id = s.species_id OR ei.target_species_id = s.species_id) DESC
                 LIMIT 2)
            )
            LIMIT :limit
            """;
        return jdbc.sql(sql)
                .param("limit", limit)
                .query(this::mapSpeciesSummary)
                .list();
    }

    public DailyFactSelectionView getDailyFacts(String requestedDate) {
        List<String> availableDates = jdbc.sql("""
            SELECT publication_date::TEXT
            FROM daily_fact_selections
            WHERE publication_status IN ('PUBLISHED', 'SCHEDULED')
            ORDER BY publication_date DESC
            """).query(String.class).list();

        Optional<Long> selectionOpt;
        if (requestedDate != null && !requestedDate.isBlank()) {
            selectionOpt = jdbc.sql("""
                SELECT selection_id FROM daily_fact_selections
                WHERE publication_date = CAST(:pubDate AS DATE)
                """).param("pubDate", requestedDate).query(Long.class).optional();
        } else {
            // Match today if available, otherwise pick deterministic day-of-year rotation or latest published
            selectionOpt = jdbc.sql("""
                SELECT selection_id FROM daily_fact_selections
                WHERE publication_date = CURRENT_DATE
                  AND publication_status = 'PUBLISHED'
                """).query(Long.class).optional();
            if (selectionOpt.isEmpty() && !availableDates.isEmpty()) {
                int idx = Math.floorMod(LocalDate.now().getDayOfYear(), availableDates.size());
                String chosenDate = availableDates.get(idx);
                selectionOpt = jdbc.sql("""
                    SELECT selection_id FROM daily_fact_selections
                    WHERE publication_date = CAST(:pubDate AS DATE)
                    """).param("pubDate", chosenDate).query(Long.class).optional();
            }
        }

        if (selectionOpt.isEmpty()) {
            return new DailyFactSelectionView(null, requestedDate, "NONE", List.of(), availableDates);
        }

        long selectionId = selectionOpt.get();
        record Header(long id, String pubDate, String status) {}
        Header hdr = jdbc.sql("""
            SELECT selection_id, publication_date::TEXT AS pub_date, publication_status
            FROM daily_fact_selections WHERE selection_id = :id
            """).param("id", selectionId)
                .query((rs, rn) -> new Header(rs.getLong("selection_id"), rs.getString("pub_date"), rs.getString("publication_status")))
                .single();

        String itemsSql = """
            SELECT
                f.fact_id,
                dfi.display_order,
                f.fact_text,
                CASE
                    WHEN fs.species_id IS NOT NULL THEN 'SPECIES'
                    WHEN fs.ecosystem_id IS NOT NULL THEN 'ECOSYSTEM'
                    WHEN fs.interaction_id IS NOT NULL THEN 'INTERACTION'
                    ELSE 'GENERAL'
                END AS subject_type,
                COALESCE(fs.species_id, fs.ecosystem_id, ei.source_species_id) AS subject_id,
                COALESCE(sp.scientific_name, ec.ecosystem_name, src_sp.scientific_name || ' → ' || tgt_sp.scientific_name) AS subject_title,
                COALESCE(sp.life_status, 'IUCN GET Ecosystem', ei.relationship_type) AS subject_subtitle
            FROM daily_fact_items dfi
            JOIN interesting_facts f ON f.fact_id = dfi.fact_id
            LEFT JOIN fact_subjects fs ON fs.fact_id = f.fact_id
            LEFT JOIN animal_species sp ON sp.species_id = fs.species_id
            LEFT JOIN ecosystems ec ON ec.ecosystem_id = fs.ecosystem_id
            LEFT JOIN ecological_interactions ei ON ei.interaction_id = fs.interaction_id
            LEFT JOIN animal_species src_sp ON src_sp.species_id = ei.source_species_id
            LEFT JOIN animal_species tgt_sp ON tgt_sp.species_id = ei.target_species_id
            WHERE dfi.selection_id = :selId
            ORDER BY dfi.display_order ASC, f.fact_id ASC
            """;

        List<DailyFactEntry> entries = jdbc.sql(itemsSql)
                .param("selId", selectionId)
                .query((rs, rn) -> new DailyFactEntry(
                        rs.getLong("fact_id"),
                        rs.getInt("display_order"),
                        rs.getString("fact_text"),
                        rs.getString("subject_type"),
                        rs.getObject("subject_id", Long.class),
                        rs.getString("subject_title"),
                        rs.getString("subject_subtitle")
                )).list();

        return new DailyFactSelectionView(hdr.id(), hdr.pubDate(), hdr.status(), entries, availableDates);
    }

    public List<CollectionCard> getAllCollections() {
        String sql = """
            SELECT
                tc.collection_id,
                tc.title,
                tc.description,
                COUNT(sci.species_id) AS species_count
            FROM thematic_collections tc
            LEFT JOIN species_collection_items sci ON sci.collection_id = tc.collection_id
            GROUP BY tc.collection_id, tc.title, tc.description
            ORDER BY tc.collection_id ASC
            """;
        return jdbc.sql(sql).query((rs, rn) -> new CollectionCard(
                rs.getLong("collection_id"),
                rs.getString("title"),
                rs.getString("description"),
                rs.getLong("species_count")
        )).list();
    }

    public List<EcosystemSummary> getAllEcosystemSummaries() {
        String sql = """
            SELECT
                e.ecosystem_id,
                e.ecosystem_name,
                e.description,
                (SELECT COUNT(DISTINCT so.species_id) FROM species_occurrences so WHERE so.ecosystem_id = e.ecosystem_id) AS species_count,
                (SELECT COUNT(*) FROM ecological_interactions ei WHERE ei.ecosystem_id = e.ecosystem_id) AS interaction_count
            FROM ecosystems e
            ORDER BY e.ecosystem_id ASC
            """;
        return jdbc.sql(sql).query((rs, rn) -> new EcosystemSummary(
                rs.getLong("ecosystem_id"),
                rs.getString("ecosystem_name"),
                rs.getString("description"),
                rs.getLong("species_count"),
                rs.getLong("interaction_count")
        )).list();
    }

    public Long getRandomSpeciesId() {
        return jdbc.sql("SELECT species_id FROM animal_species ORDER BY RANDOM() LIMIT 1")
                .query(Long.class)
                .optional()
                .orElse(1L);
    }

    public List<SearchResultItem> globalSearch(String rawQuery, String entityTypeFilter, int limit) {
        if (rawQuery == null || rawQuery.trim().isEmpty()) {
            return List.of();
        }
        String q = rawQuery.trim();
        String likePrefix = q + "%";
        String likeAny = "%" + q + "%";

        List<SearchResultItem> results = new ArrayList<>();

        if (entityTypeFilter == null || entityTypeFilter.isBlank() || "species".equalsIgnoreCase(entityTypeFilter)) {
            String speciesSql = """
                SELECT
                    s.species_id,
                    s.scientific_name,
                    s.life_status,
                    COALESCE(
                        (SELECT scn.common_name FROM species_common_names scn
                         WHERE scn.species_id = s.species_id
                           AND natdex_norm(scn.common_name) LIKE '%' || natdex_norm(:q) || '%'
                         ORDER BY
                           CASE
                             WHEN natdex_norm(scn.common_name) = natdex_norm(:q) THEN 0
                             WHEN natdex_norm(scn.common_name) LIKE natdex_norm(:q) || '%' THEN 1
                             ELSE 2
                           END,
                           CASE WHEN scn.language = 'en' THEN 0 ELSE 1 END,
                           scn.common_name_id
                         LIMIT 1),
                        (SELECT scn.common_name FROM species_common_names scn
                         WHERE scn.species_id = s.species_id AND scn.language = 'en'
                         ORDER BY scn.common_name_id LIMIT 1),
                        g.taxon_name
                    ) AS subtitle,
                    COALESCE(
                        (SELECT LEFT(f.fact_text, 160) FROM interesting_facts f
                         JOIN fact_subjects fs ON fs.fact_id = f.fact_id
                         WHERE fs.species_id = s.species_id AND f.publication_status = 'PUBLISHED'
                         ORDER BY f.fact_id LIMIT 1),
                        ''
                    ) AS snippet
                FROM animal_species s
                LEFT JOIN taxonomic_groups g ON g.taxon_id = s.genus_id
                WHERE natdex_norm(s.scientific_name) LIKE '%' || natdex_norm(:q) || '%'
                   OR EXISTS (
                       SELECT 1 FROM species_common_names scn
                       WHERE scn.species_id = s.species_id
                         AND natdex_norm(scn.common_name) LIKE '%' || natdex_norm(:q) || '%'
                   )
                ORDER BY
                    CASE
                        WHEN natdex_norm(s.scientific_name) = natdex_norm(:q) THEN 0
                        WHEN EXISTS (
                            SELECT 1 FROM species_common_names scn
                            WHERE scn.species_id = s.species_id
                              AND natdex_norm(scn.common_name) = natdex_norm(:q)
                        ) THEN 0
                        WHEN natdex_norm(s.scientific_name) LIKE natdex_norm(:q) || '%' THEN 1
                        WHEN EXISTS (
                            SELECT 1 FROM species_common_names scn
                            WHERE scn.species_id = s.species_id
                              AND natdex_norm(scn.common_name) LIKE natdex_norm(:q) || '%'
                        ) THEN 1
                        ELSE 2
                    END,
                    s.scientific_name ASC
                LIMIT :limit
                """;
            results.addAll(jdbc.sql(speciesSql)
                    .param("q", q)
                    .param("limit", limit)
                    .query((rs, rn) -> new SearchResultItem(
                            "species",
                            rs.getLong("species_id"),
                            rs.getString("scientific_name"),
                            rs.getString("subtitle"),
                            rs.getString("life_status"),
                            rs.getString("snippet")
                    )).list());
        }

        int secondaryLimit = Math.max(4, limit / 2);

        if (entityTypeFilter == null || entityTypeFilter.isBlank() || "taxon".equalsIgnoreCase(entityTypeFilter)) {
            String taxonSql = """
                SELECT tg.taxon_id, tg.taxon_name, tg.taxonomic_rank, pt.taxon_name AS parent_name
                FROM taxonomic_groups tg
                LEFT JOIN taxonomic_groups pt ON pt.taxon_id = tg.parent_taxon_id
                WHERE tg.taxon_name ILIKE :likeAny
                ORDER BY
                    CASE WHEN LOWER(tg.taxon_name) = LOWER(:q) THEN 0
                         WHEN tg.taxon_name ILIKE :likePrefix THEN 1
                         ELSE 2 END,
                    tg.taxon_name ASC
                LIMIT :limit
                """;
            results.addAll(jdbc.sql(taxonSql)
                    .param("q", q)
                    .param("likePrefix", likePrefix)
                    .param("likeAny", likeAny)
                    .param("limit", secondaryLimit)
                    .query((rs, rn) -> new SearchResultItem(
                            "taxon",
                            rs.getLong("taxon_id"),
                            rs.getString("taxon_name"),
                            rs.getString("parent_name") != null ? "Parent clade: " + rs.getString("parent_name") : "Root Taxon",
                            rs.getString("taxonomic_rank"),
                            "Taxonomic group in Kingdom Animalia"
                    )).list());
        }

        if (entityTypeFilter == null || entityTypeFilter.isBlank() || "ecosystem".equalsIgnoreCase(entityTypeFilter)) {
            results.addAll(jdbc.sql("""
                SELECT ecosystem_id, ecosystem_name, COALESCE(LEFT(description, 150), '') AS descr
                FROM ecosystems
                WHERE ecosystem_name ILIKE :likeAny OR description ILIKE :likeAny
                ORDER BY ecosystem_id LIMIT :limit
                """)
                    .param("likeAny", likeAny)
                    .param("limit", secondaryLimit)
                    .query((rs, rn) -> new SearchResultItem(
                            "ecosystem",
                            rs.getLong("ecosystem_id"),
                            rs.getString("ecosystem_name"),
                            "IUCN GET Ecosystem / Biome",
                            "BIOME",
                            rs.getString("descr")
                    )).list());
        }

        if (entityTypeFilter == null || entityTypeFilter.isBlank() || "region".equalsIgnoreCase(entityTypeFilter)) {
            results.addAll(jdbc.sql("""
                SELECT region_id, region_name
                FROM geographic_regions
                WHERE region_name ILIKE :likeAny
                ORDER BY region_name LIMIT :limit
                """)
                    .param("likeAny", likeAny)
                    .param("limit", secondaryLimit)
                    .query((rs, rn) -> new SearchResultItem(
                            "region",
                            rs.getLong("region_id"),
                            rs.getString("region_name"),
                            "Biogeographic Realm & Fossil Region",
                            "REGION",
                            ""
                    )).list());
        }

        if (entityTypeFilter == null || entityTypeFilter.isBlank() || "interval".equalsIgnoreCase(entityTypeFilter)) {
            results.addAll(jdbc.sql("""
                SELECT interval_id, interval_name, temporal_extent
                FROM time_intervals
                WHERE interval_name ILIKE :likeAny OR temporal_extent ILIKE :likeAny
                ORDER BY interval_id LIMIT :limit
                """)
                    .param("likeAny", likeAny)
                    .param("limit", secondaryLimit)
                    .query((rs, rn) -> new SearchResultItem(
                            "interval",
                            rs.getLong("interval_id"),
                            rs.getString("interval_name"),
                            rs.getString("temporal_extent"),
                            "EPOCH / AGE",
                            ""
                    )).list());
        }

        return results.size() > limit ? results.subList(0, limit) : results;
    }

    public EntityPreviewDto getEntityPreview(String entityType, long id) {
        return switch (entityType.toLowerCase()) {
            case "species" -> jdbc.sql("""
                SELECT
                    v.species_id,
                    v.scientific_name,
                    v.life_status,
                    v.genus_name,
                    v.parent_taxon_name,
                    v.parent_taxonomic_rank,
                    COALESCE(
                        (SELECT scn.common_name FROM species_common_names scn
                         WHERE scn.species_id = v.species_id AND scn.language = 'en'
                         ORDER BY scn.common_name_id LIMIT 1),
                        (SELECT scn.common_name FROM species_common_names scn
                         WHERE scn.species_id = v.species_id
                         ORDER BY scn.common_name_id LIMIT 1)
                    ) AS common_name,
                    COALESCE(
                        (SELECT f.fact_text FROM interesting_facts f
                         JOIN fact_subjects fs ON fs.fact_id = f.fact_id
                         WHERE fs.species_id = v.species_id AND f.publication_status = 'PUBLISHED'
                         ORDER BY f.fact_id LIMIT 1),
                        'Cataloged Animalia species in Netdex.'
                    ) AS extract,
                    (SELECT COUNT(*) FROM ecological_interactions ei
                     WHERE ei.source_species_id = v.species_id OR ei.target_species_id = v.species_id) AS interactions,
                    (SELECT COUNT(DISTINCT so.ecosystem_id) FROM species_occurrences so WHERE so.species_id = v.species_id) AS habitats,
                    (SELECT COUNT(DISTINCT so.region_id) FROM species_occurrences so WHERE so.species_id = v.species_id) AS regions
                FROM v_species_full_profile v
                WHERE v.species_id = :id
                """)
                    .param("id", id)
                    .query((rs, rn) -> {
                        String breadcrumb = (rs.getString("parent_taxon_name") != null ? rs.getString("parent_taxon_name") + " › " : "")
                                + (rs.getString("genus_name") != null ? rs.getString("genus_name") : "Animalia");
                        List<String> pills = List.of(
                                rs.getLong("interactions") + " interactions",
                                rs.getLong("habitats") + " ecosystems",
                                rs.getLong("regions") + " regions"
                        );
                        return new EntityPreviewDto(
                                "species",
                                rs.getLong("species_id"),
                                rs.getString("scientific_name"),
                                true,
                                rs.getString("common_name"),
                                rs.getString("life_status"),
                                breadcrumb,
                                rs.getString("extract"),
                                pills
                        );
                    }).optional()
                    .orElseThrow(() -> new ResourceNotFoundException("Species not found: " + id));

            case "taxon" -> jdbc.sql("""
                WITH RECURSIVE sub AS (
                    SELECT taxon_id FROM taxonomic_groups WHERE taxon_id = :id
                    UNION ALL
                    SELECT tg.taxon_id FROM taxonomic_groups tg JOIN sub ON tg.parent_taxon_id = sub.taxon_id
                )
                SELECT
                    t.taxon_id,
                    t.taxon_name,
                    t.taxonomic_rank,
                    pt.taxon_name AS parent_name,
                    pt.taxonomic_rank AS parent_rank,
                    (SELECT COUNT(*) FROM taxonomic_groups c WHERE c.parent_taxon_id = t.taxon_id) AS child_taxa,
                    (SELECT COUNT(*) FROM animal_species s WHERE s.genus_id IN (SELECT taxon_id FROM sub)) AS species_cnt
                FROM taxonomic_groups t
                LEFT JOIN taxonomic_groups pt ON pt.taxon_id = t.parent_taxon_id
                WHERE t.taxon_id = :id
                """)
                    .param("id", id)
                    .query((rs, rn) -> {
                        String rank = rs.getString("taxonomic_rank");
                        boolean italic = "GENUS".equals(rank) || "SUBGENUS".equals(rank);
                        String parent = rs.getString("parent_name") != null
                                ? "Parent " + rs.getString("parent_rank").toLowerCase() + ": " + rs.getString("parent_name")
                                : "Top-level Taxonomic Domain";
                        String extract = rs.getString("taxon_name") + " is a taxonomic " + rank.toLowerCase()
                                + " within the Tree of Life containing " + rs.getLong("species_cnt")
                                + " cataloged species across its descendant clades.";
                        return new EntityPreviewDto(
                                "taxon",
                                rs.getLong("taxon_id"),
                                rs.getString("taxon_name"),
                                italic,
                                "Taxonomic Rank: " + rank,
                                rank,
                                parent,
                                extract,
                                List.of(rs.getLong("species_cnt") + " species", rs.getLong("child_taxa") + " direct child clades")
                        );
                    }).optional()
                    .orElseThrow(() -> new ResourceNotFoundException("Taxon not found: " + id));

            case "ecosystem" -> jdbc.sql("""
                SELECT
                    e.ecosystem_id,
                    e.ecosystem_name,
                    COALESCE(e.description, 'Global ecosystem unit.') AS description,
                    (SELECT COUNT(DISTINCT so.species_id) FROM species_occurrences so WHERE so.ecosystem_id = e.ecosystem_id) AS sp_cnt,
                    (SELECT COUNT(*) FROM ecological_interactions ei WHERE ei.ecosystem_id = e.ecosystem_id) AS int_cnt,
                    (SELECT COUNT(DISTINCT so.region_id) FROM species_occurrences so WHERE so.ecosystem_id = e.ecosystem_id) AS reg_cnt
                FROM ecosystems e
                WHERE e.ecosystem_id = :id
                """)
                    .param("id", id)
                    .query((rs, rn) -> new EntityPreviewDto(
                            "ecosystem",
                            rs.getLong("ecosystem_id"),
                            rs.getString("ecosystem_name"),
                            false,
                            "IUCN Global Ecosystem Typology (GET v2.1)",
                            "ECOSYSTEM",
                            "Biome & Paleo-environment",
                            rs.getString("description"),
                            List.of(rs.getLong("sp_cnt") + " species", rs.getLong("int_cnt") + " interactions", rs.getLong("reg_cnt") + " regions")
                    )).optional()
                    .orElseThrow(() -> new ResourceNotFoundException("Ecosystem not found: " + id));

            case "region" -> jdbc.sql("""
                SELECT
                    r.region_id,
                    r.region_name,
                    (SELECT COUNT(DISTINCT so.species_id) FROM species_occurrences so WHERE so.region_id = r.region_id) AS sp_cnt,
                    (SELECT COUNT(DISTINCT so.ecosystem_id) FROM species_occurrences so WHERE so.region_id = r.region_id) AS eco_cnt
                FROM geographic_regions r
                WHERE r.region_id = :id
                """)
                    .param("id", id)
                    .query((rs, rn) -> new EntityPreviewDto(
                            "region",
                            rs.getLong("region_id"),
                            rs.getString("region_name"),
                            false,
                            "Biogeographic Realm / Fossil Formation Region",
                            "REGION",
                            "Global Biogeography",
                            "Documented biogeographic distribution zone hosting " + rs.getLong("sp_cnt")
                                    + " cataloged species across " + rs.getLong("eco_cnt") + " distinct ecosystem types.",
                            List.of(rs.getLong("sp_cnt") + " species", rs.getLong("eco_cnt") + " ecosystems")
                    )).optional()
                    .orElseThrow(() -> new ResourceNotFoundException("Region not found: " + id));

            case "interval" -> jdbc.sql("""
                SELECT
                    ti.interval_id,
                    ti.interval_name,
                    ti.temporal_extent,
                    (SELECT COUNT(DISTINCT so.species_id) FROM species_occurrences so WHERE so.interval_id = ti.interval_id) AS sp_cnt,
                    (SELECT COUNT(*) FROM ecological_interactions ei WHERE ei.interval_id = ti.interval_id) AS int_cnt
                FROM time_intervals ti
                WHERE ti.interval_id = :id
                """)
                    .param("id", id)
                    .query((rs, rn) -> new EntityPreviewDto(
                            "interval",
                            rs.getLong("interval_id"),
                            rs.getString("interval_name"),
                            false,
                            rs.getString("temporal_extent"),
                            "GEOLOGICAL INTERVAL",
                            "Chronostratigraphic Time Scale",
                            rs.getString("interval_name") + " (" + rs.getString("temporal_extent")
                                    + ") encompasses " + rs.getLong("sp_cnt") + " documented species occurrences in Netdex.",
                            List.of(rs.getString("temporal_extent"), rs.getLong("sp_cnt") + " species")
                    )).optional()
                    .orElseThrow(() -> new ResourceNotFoundException("Interval not found: " + id));

            default -> throw new IllegalArgumentException("Unsupported preview entity type: " + entityType);
        };
    }

    public LookupsDto getLookups() {
        List<TaxonCrumb> allTaxa = jdbc.sql("""
            SELECT taxon_id, parent_taxon_id, taxon_name, taxonomic_rank
            FROM taxonomic_groups
            ORDER BY taxon_name ASC
            """).query((rs, rn) -> new TaxonCrumb(
                rs.getLong("taxon_id"),
                rs.getObject("parent_taxon_id", Long.class),
                rs.getString("taxon_name"),
                rs.getString("taxonomic_rank"),
                0
        )).list();

        List<TaxonCrumb> genera = allTaxa.stream()
                .filter(t -> "GENUS".equals(t.taxonomicRank()) || "SUBGENUS".equals(t.taxonomicRank()))
                .toList();

        List<RegionSummary> regions = jdbc.sql("""
            SELECT
                r.region_id,
                r.region_name,
                COUNT(DISTINCT so.species_id) AS sp_cnt,
                COUNT(DISTINCT CASE WHEN s.life_status = 'EXTINCT' THEN s.species_id END) AS ext_cnt,
                COUNT(DISTINCT CASE WHEN s.life_status IN ('CRITICALLY_ENDANGERED','ENDANGERED','VULNERABLE') THEN s.species_id END) AS thr_cnt,
                COUNT(DISTINCT so.ecosystem_id) AS eco_cnt
            FROM geographic_regions r
            LEFT JOIN species_occurrences so ON so.region_id = r.region_id
            LEFT JOIN animal_species s ON s.species_id = so.species_id
            GROUP BY r.region_id, r.region_name
            ORDER BY r.region_name ASC
            """).query((rs, rn) -> new RegionSummary(
                rs.getLong("region_id"),
                rs.getString("region_name"),
                rs.getLong("sp_cnt"),
                rs.getLong("ext_cnt"),
                rs.getLong("thr_cnt"),
                rs.getLong("eco_cnt")
        )).list();

        List<IntervalSummary> intervals = jdbc.sql("""
            SELECT
                ti.interval_id,
                ti.interval_name,
                ti.temporal_extent,
                (SELECT COUNT(DISTINCT so.species_id) FROM species_occurrences so WHERE so.interval_id = ti.interval_id) AS sp_cnt,
                (SELECT COUNT(*) FROM ecological_interactions ei WHERE ei.interval_id = ti.interval_id) AS int_cnt
            FROM time_intervals ti
            ORDER BY ti.interval_id ASC
            """).query((rs, rn) -> new IntervalSummary(
                rs.getLong("interval_id"),
                rs.getString("interval_name"),
                rs.getString("temporal_extent"),
                rs.getLong("sp_cnt"),
                rs.getLong("int_cnt")
        )).list();

        return new LookupsDto(
                List.of("EXTANT", "EXTINCT", "EXTINCT_IN_THE_WILD", "CRITICALLY_ENDANGERED",
                        "ENDANGERED", "VULNERABLE", "NEAR_THREATENED", "LEAST_CONCERN", "DATA_DEFICIENT"),
                List.of("DOMAIN", "KINGDOM", "PHYLUM", "SUBPHYLUM", "SUPERCLASS",
                        "CLASS", "SUBCLASS", "SUPERORDER", "ORDER", "SUBORDER", "INFRAORDER",
                        "SUPERFAMILY", "FAMILY", "SUBFAMILY", "TRIBE", "GENUS", "SUBGENUS", "CLADE"),
                List.of("PREDATION", "PARASITISM", "COMPETITION", "MUTUALISM",
                        "COMMENSALISM", "AMENSALISM", "SCAVENGING", "HERBIVORY"),
                List.of("DIRECT_OBSERVATION", "FOSSIL_EVIDENCE", "STOMACH_CONTENT",
                        "ISOTOPIC_ANALYSIS", "INFERRED", "DISPUTED"),
                List.of("CONFIRMED", "PROBABLE", "QUESTIONABLE", "INTRODUCED", "REINTRODUCED", "EXTIRPATED"),
                List.of("DRAFT", "UNDER_REVIEW", "PUBLISHED", "ARCHIVED"),
                genera,
                allTaxa,
                getAllEcosystemSummaries(),
                regions,
                intervals,
                getAllCollections()
        );
    }

    private SpeciesSummary mapSpeciesSummary(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new SpeciesSummary(
                rs.getLong("species_id"),
                rs.getString("scientific_name"),
                rs.getString("primary_common_name"),
                rs.getString("life_status"),
                rs.getObject("genus_id", Long.class),
                rs.getString("genus_name"),
                rs.getString("parent_taxon_name"),
                rs.getString("parent_taxonomic_rank"),
                rs.getString("snippet"),
                rs.getInt("interaction_count"),
                rs.getInt("occurrence_count"),
                rs.getString("primary_thumb_url")
        );
    }
}
