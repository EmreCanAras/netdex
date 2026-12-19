package com.netdex.repository;

import com.netdex.dto.ContributionDtos.*;
import com.netdex.dto.WikiDtos.*;
import com.netdex.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Repository
public class SpeciesJdbcRepository {

    private final JdbcClient jdbc;

    public SpeciesJdbcRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<SpeciesSummary> listSpecies(
            String q,
            String lifeStatus,
            Long taxonId,
            Long ecosystemId,
            Long regionId,
            Long intervalId,
            Long collectionId,
            String sort,
            int limit,
            int offset
    ) {
        String searchQuery = (q != null && !q.isBlank()) ? q.trim() : null;
        String orderClause = switch (sort == null ? "scientific" : sort) {
            case "interactions" -> "interaction_count DESC, v.scientific_name ASC";
            case "occurrences" -> "occurrence_count DESC, v.scientific_name ASC";
            case "recent" -> "v.species_id DESC";
            default -> "v.scientific_name ASC";
        };

        String sql = """
            WITH RECURSIVE clade AS (
                SELECT taxon_id FROM taxonomic_groups WHERE :taxonId::BIGINT IS NOT NULL AND taxon_id = :taxonId::BIGINT
                UNION ALL
                SELECT tg.taxon_id FROM taxonomic_groups tg JOIN clade c ON tg.parent_taxon_id = c.taxon_id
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
                    (SELECT LEFT(f.fact_text, 220) FROM interesting_facts f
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
            WHERE (:searchQuery::TEXT IS NULL
                   OR natdex_norm(v.scientific_name) LIKE '%%' || natdex_norm(:searchQuery::TEXT) || '%%'
                   OR EXISTS (SELECT 1 FROM species_common_names scn
                              WHERE scn.species_id = v.species_id
                                AND natdex_norm(scn.common_name) LIKE '%%' || natdex_norm(:searchQuery::TEXT) || '%%'))
              AND (:lifeStatus::TEXT IS NULL OR v.life_status = :lifeStatus::TEXT)
              AND (:taxonId::BIGINT IS NULL OR v.genus_id IN (SELECT taxon_id FROM clade))
              AND (:ecosystemId::BIGINT IS NULL OR EXISTS (
                    SELECT 1 FROM species_occurrences so
                    WHERE so.species_id = v.species_id AND so.ecosystem_id = :ecosystemId::BIGINT))
              AND (:regionId::BIGINT IS NULL OR EXISTS (
                    SELECT 1 FROM species_occurrences so
                    WHERE so.species_id = v.species_id AND so.region_id = :regionId::BIGINT))
              AND (:intervalId::BIGINT IS NULL OR EXISTS (
                    SELECT 1 FROM species_occurrences so
                    WHERE so.species_id = v.species_id AND so.interval_id = :intervalId::BIGINT))
              AND (:collectionId::BIGINT IS NULL OR EXISTS (
                    SELECT 1 FROM species_collection_items sci
                    WHERE sci.species_id = v.species_id AND sci.collection_id = :collectionId::BIGINT))
            ORDER BY %s
            LIMIT :limit OFFSET :offset
            """.formatted(orderClause);

        return jdbc.sql(sql)
                .param("searchQuery", searchQuery)
                .param("lifeStatus", (lifeStatus != null && !lifeStatus.isBlank()) ? lifeStatus : null)
                .param("taxonId", taxonId)
                .param("ecosystemId", ecosystemId)
                .param("regionId", regionId)
                .param("intervalId", intervalId)
                .param("collectionId", collectionId)
                .param("limit", Math.min(Math.max(limit, 1), 200))
                .param("offset", Math.max(offset, 0))
                .query((rs, rn) -> new SpeciesSummary(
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
                )).list();
    }

    public SpeciesArticleDto getSpeciesArticle(long speciesId) {
        record BaseSpecies(long id, String scientificName, String lifeStatus, Long genusId,
                           String genusName, String createdAt, String updatedAt) {}

        BaseSpecies base = jdbc.sql("""
            SELECT species_id, scientific_name, life_status, genus_id, genus_name,
                   created_at::TEXT AS created_at, updated_at::TEXT AS updated_at
            FROM v_species_full_profile
            WHERE species_id = :id
            """)
                .param("id", speciesId)
                .query((rs, rn) -> new BaseSpecies(
                        rs.getLong("species_id"),
                        rs.getString("scientific_name"),
                        rs.getString("life_status"),
                        rs.getObject("genus_id", Long.class),
                        rs.getString("genus_name"),
                        rs.getString("created_at"),
                        rs.getString("updated_at")
                )).optional()
                .orElseThrow(() -> new ResourceNotFoundException("Species not found: " + speciesId));

        // 1. Recursive taxonomic lineage (root -> genus)
        List<TaxonCrumb> lineage = base.genusId() == null ? List.of() : jdbc.sql("""
            WITH RECURSIVE anc AS (
                SELECT taxon_id, parent_taxon_id, taxon_name, taxonomic_rank, 1 AS step
                FROM taxonomic_groups
                WHERE taxon_id = :genusId
                UNION ALL
                SELECT tg.taxon_id, tg.parent_taxon_id, tg.taxon_name, tg.taxonomic_rank, anc.step + 1
                FROM taxonomic_groups tg
                JOIN anc ON tg.taxon_id = anc.parent_taxon_id
            )
            SELECT taxon_id, parent_taxon_id, taxon_name, taxonomic_rank, step
            FROM anc
            ORDER BY step DESC
            """)
                .param("genusId", base.genusId())
                .query((rs, rn) -> new TaxonCrumb(
                        rs.getLong("taxon_id"),
                        rs.getObject("parent_taxon_id", Long.class),
                        rs.getString("taxon_name"),
                        rs.getString("taxonomic_rank"),
                        rn
                )).list();

        // 2. Sibling species in the same genus
        List<SpeciesSummary> siblings = base.genusId() == null ? List.of() : jdbc.sql("""
            SELECT
                s.species_id,
                s.scientific_name,
                (SELECT scn.common_name FROM species_common_names scn
                 WHERE scn.species_id = s.species_id AND scn.language = 'en'
                 ORDER BY scn.common_name_id LIMIT 1) AS primary_common_name,
                s.life_status,
                s.genus_id,
                :genusName AS genus_name,
                NULL::TEXT AS parent_taxon_name,
                NULL::TEXT AS parent_taxonomic_rank,
                '' AS snippet,
                (SELECT COUNT(*)::INT FROM ecological_interactions ei
                 WHERE ei.source_species_id = s.species_id OR ei.target_species_id = s.species_id) AS interaction_count,
                (SELECT COUNT(*)::INT FROM species_occurrences so WHERE so.species_id = s.species_id) AS occurrence_count,
                pm.thumb_url AS primary_thumb_url
            FROM animal_species s
            LEFT JOIN v_species_primary_media pm ON pm.species_id = s.species_id
            WHERE s.genus_id = :genusId AND s.species_id <> :speciesId
            ORDER BY s.scientific_name ASC
            LIMIT 24
            """)
                .param("genusId", base.genusId())
                .param("genusName", base.genusName())
                .param("speciesId", speciesId)
                .query((rs, rn) -> new SpeciesSummary(
                        rs.getLong("species_id"),
                        rs.getString("scientific_name"),
                        rs.getString("primary_common_name"),
                        rs.getString("life_status"),
                        rs.getObject("genus_id", Long.class),
                        rs.getString("genus_name"),
                        null,
                        null,
                        "",
                        rs.getInt("interaction_count"),
                        rs.getInt("occurrence_count"),
                        rs.getString("primary_thumb_url")
                )).list();

        // 3. Common names
        List<CommonNameDto> commonNames = jdbc.sql("""
            SELECT common_name_id, common_name, language
            FROM species_common_names
            WHERE species_id = :speciesId
            ORDER BY CASE WHEN language = 'en' THEN 0 WHEN language = 'tr' THEN 1 ELSE 2 END,
                     language ASC, common_name ASC
            """)
                .param("speciesId", speciesId)
                .query((rs, rn) -> new CommonNameDto(
                        rs.getLong("common_name_id"),
                        rs.getString("common_name"),
                        rs.getString("language")
                )).list();

        String primaryCommonName = commonNames.stream()
                .filter(cn -> "en".equalsIgnoreCase(cn.language()))
                .map(CommonNameDto::commonName)
                .findFirst()
                .orElseGet(() -> commonNames.isEmpty() ? null : commonNames.get(0).commonName());

        // 4. Raw facts, occurrences, interactions (we'll attach numbered citations next!)
        record RawFact(long factId, String factText, String pubStatus) {}
        List<RawFact> rawFacts = jdbc.sql("""
            SELECT f.fact_id, f.fact_text, f.publication_status
            FROM interesting_facts f
            JOIN fact_subjects fs ON fs.fact_id = f.fact_id
            WHERE fs.species_id = :speciesId
            ORDER BY CASE WHEN f.publication_status = 'PUBLISHED' THEN 0 ELSE 1 END, f.fact_id ASC
            """)
                .param("speciesId", speciesId)
                .query((rs, rn) -> new RawFact(
                        rs.getLong("fact_id"),
                        rs.getString("fact_text"),
                        rs.getString("publication_status")
                )).list();

        record RawOcc(long occurrenceId, long ecosystemId, String ecosystemName,
                      long intervalId, String intervalName, String temporalExtent,
                      long regionId, String regionName, String status) {}
        List<RawOcc> rawOccs = jdbc.sql("""
            SELECT
                so.occurrence_id,
                so.ecosystem_id,
                e.ecosystem_name,
                so.interval_id,
                ti.interval_name,
                ti.temporal_extent,
                so.region_id,
                r.region_name,
                so.occurrence_status
            FROM species_occurrences so
            JOIN ecosystems e ON e.ecosystem_id = so.ecosystem_id
            JOIN time_intervals ti ON ti.interval_id = so.interval_id
            JOIN geographic_regions r ON r.region_id = so.region_id
            WHERE so.species_id = :speciesId
            ORDER BY ti.interval_id ASC, e.ecosystem_name ASC, r.region_name ASC
            """)
                .param("speciesId", speciesId)
                .query((rs, rn) -> new RawOcc(
                        rs.getLong("occurrence_id"),
                        rs.getLong("ecosystem_id"),
                        rs.getString("ecosystem_name"),
                        rs.getLong("interval_id"),
                        rs.getString("interval_name"),
                        rs.getString("temporal_extent"),
                        rs.getLong("region_id"),
                        rs.getString("region_name"),
                        rs.getString("occurrence_status")
                )).list();

        record RawInt(long interactionId, String direction, long srcId, String srcSci, String srcCommon, String srcStatus,
                      long tgtId, String tgtSci, String tgtCommon, String tgtStatus,
                      String relType, String evidenceStatus, Long ecoId, String ecoName,
                      Long intvId, String intvName, String tempExtent) {}
        List<RawInt> rawInts = jdbc.sql("""
            SELECT
                ven.interaction_id,
                CASE WHEN ven.source_species_id = :speciesId THEN 'OUTGOING' ELSE 'INCOMING' END AS direction,
                ven.source_species_id,
                ven.source_scientific_name,
                (SELECT scn.common_name FROM species_common_names scn
                 WHERE scn.species_id = ven.source_species_id AND scn.language = 'en'
                 ORDER BY scn.common_name_id LIMIT 1) AS src_common,
                ven.source_life_status,
                ven.target_species_id,
                ven.target_scientific_name,
                (SELECT scn.common_name FROM species_common_names scn
                 WHERE scn.species_id = ven.target_species_id AND scn.language = 'en'
                 ORDER BY scn.common_name_id LIMIT 1) AS tgt_common,
                ven.target_life_status,
                ven.relationship_type,
                ven.evidence_status,
                ven.ecosystem_id,
                ven.ecosystem_name,
                ven.interval_id,
                ven.interval_name,
                ven.temporal_extent
            FROM v_ecological_network ven
            WHERE ven.source_species_id = :speciesId OR ven.target_species_id = :speciesId
            ORDER BY
                CASE WHEN ven.source_species_id = :speciesId THEN 0 ELSE 1 END,
                ven.relationship_type ASC,
                ven.target_scientific_name ASC,
                ven.source_scientific_name ASC
            """)
                .param("speciesId", speciesId)
                .query((rs, rn) -> new RawInt(
                        rs.getLong("interaction_id"),
                        rs.getString("direction"),
                        rs.getLong("source_species_id"),
                        rs.getString("source_scientific_name"),
                        rs.getString("src_common"),
                        rs.getString("source_life_status"),
                        rs.getLong("target_species_id"),
                        rs.getString("target_scientific_name"),
                        rs.getString("tgt_common"),
                        rs.getString("target_life_status"),
                        rs.getString("relationship_type"),
                        rs.getString("evidence_status"),
                        rs.getObject("ecosystem_id", Long.class),
                        rs.getString("ecosystem_name"),
                        rs.getObject("interval_id", Long.class),
                        rs.getString("interval_name"),
                        rs.getString("temporal_extent")
                )).list();

        // Interaction facts (if any exist for these interactions)
        Map<Long, List<String>> intFactsMap = new HashMap<>();
        if (!rawInts.isEmpty()) {
            List<Long> intIds = rawInts.stream().map(RawInt::interactionId).toList();
            jdbc.sql("""
                SELECT fs.interaction_id, f.fact_text
                FROM fact_subjects fs
                JOIN interesting_facts f ON f.fact_id = fs.fact_id
                WHERE fs.interaction_id IN (:intIds)
                  AND f.publication_status = 'PUBLISHED'
                ORDER BY f.fact_id ASC
                """)
                    .param("intIds", intIds)
                    .query((rs, rn) -> {
                        intFactsMap.computeIfAbsent(rs.getLong("interaction_id"), k -> new ArrayList<>())
                                .add(rs.getString("fact_text"));
                        return null;
                    }).list();
        }

        // 5. Thematic collections for this species
        List<CollectionCard> collections = jdbc.sql("""
            SELECT
                tc.collection_id,
                tc.title,
                tc.description,
                (SELECT COUNT(*) FROM species_collection_items x WHERE x.collection_id = tc.collection_id) AS species_count
            FROM thematic_collections tc
            JOIN species_collection_items sci ON sci.collection_id = tc.collection_id
            WHERE sci.species_id = :speciesId
            ORDER BY tc.title ASC
            """)
                .param("speciesId", speciesId)
                .query((rs, rn) -> new CollectionCard(
                        rs.getLong("collection_id"),
                        rs.getString("title"),
                        rs.getString("description"),
                        rs.getLong("species_count")
                )).list();

        // 6. Gather all entity_citations across species, facts, occurrences, interactions
        record RawCit(long citationId, long sourceId, String title, String details, String targetType, long targetId) {}
        List<RawCit> allRawCits = new ArrayList<>();

        allRawCits.addAll(jdbc.sql("""
            SELECT ec.citation_id, rs.source_id, rs.title, rs.citation_details
            FROM entity_citations ec
            JOIN reference_sources rs ON rs.source_id = ec.source_id
            WHERE ec.species_id = :speciesId
            ORDER BY ec.citation_id ASC
            """).param("speciesId", speciesId)
                .query((rs, rn) -> new RawCit(rs.getLong("citation_id"), rs.getLong("source_id"),
                        rs.getString("title"), rs.getString("citation_details"), "SPECIES", speciesId))
                .list());

        if (!rawFacts.isEmpty()) {
            allRawCits.addAll(jdbc.sql("""
                SELECT ec.citation_id, rs.source_id, rs.title, rs.citation_details, ec.fact_id
                FROM entity_citations ec
                JOIN reference_sources rs ON rs.source_id = ec.source_id
                WHERE ec.fact_id IN (:ids)
                ORDER BY ec.citation_id ASC
                """).param("ids", rawFacts.stream().map(RawFact::factId).toList())
                    .query((rs, rn) -> new RawCit(rs.getLong("citation_id"), rs.getLong("source_id"),
                            rs.getString("title"), rs.getString("citation_details"), "FACT", rs.getLong("fact_id")))
                    .list());
        }

        if (!rawOccs.isEmpty()) {
            allRawCits.addAll(jdbc.sql("""
                SELECT ec.citation_id, rs.source_id, rs.title, rs.citation_details, ec.occurrence_id
                FROM entity_citations ec
                JOIN reference_sources rs ON rs.source_id = ec.source_id
                WHERE ec.occurrence_id IN (:ids)
                ORDER BY ec.citation_id ASC
                """).param("ids", rawOccs.stream().map(RawOcc::occurrenceId).toList())
                    .query((rs, rn) -> new RawCit(rs.getLong("citation_id"), rs.getLong("source_id"),
                            rs.getString("title"), rs.getString("citation_details"), "OCCURRENCE", rs.getLong("occurrence_id")))
                    .list());
        }

        if (!rawInts.isEmpty()) {
            allRawCits.addAll(jdbc.sql("""
                SELECT ec.citation_id, rs.source_id, rs.title, rs.citation_details, ec.interaction_id
                FROM entity_citations ec
                JOIN reference_sources rs ON rs.source_id = ec.source_id
                WHERE ec.interaction_id IN (:ids)
                ORDER BY ec.citation_id ASC
                """).param("ids", rawInts.stream().map(RawInt::interactionId).toList())
                    .query((rs, rn) -> new RawCit(rs.getLong("citation_id"), rs.getLong("source_id"),
                            rs.getString("title"), rs.getString("citation_details"), "INTERACTION", rs.getLong("interaction_id")))
                    .list());
        }

        // Deduplicate reference numbers by sourceId (authentic Wikipedia <ref name="..."> style!)
        Map<Long, Integer> sourceToRefNum = new LinkedHashMap<>();
        List<CitationRef> references = new ArrayList<>();
        Map<String, List<Integer>> targetRefNums = new HashMap<>();
        Map<String, List<Long>> targetCitIds = new HashMap<>();

        for (RawCit rc : allRawCits) {
            int refNum = sourceToRefNum.computeIfAbsent(rc.sourceId(), sid -> {
                int nextNum = sourceToRefNum.size() + 1;
                references.add(new CitationRef(
                        rc.citationId(),
                        rc.sourceId(),
                        nextNum,
                        rc.title(),
                        rc.details(),
                        rc.targetType(),
                        rc.targetId()
                ));
                return nextNum;
            });
            String key = rc.targetType() + ":" + rc.targetId();
            List<Integer> nums = targetRefNums.computeIfAbsent(key, k -> new ArrayList<>());
            if (!nums.contains(refNum)) {
                nums.add(refNum);
            }
            targetCitIds.computeIfAbsent(key, k -> new ArrayList<>()).add(rc.citationId());
        }

        List<CuratedFactDto> facts = rawFacts.stream()
                .map(rf -> new CuratedFactDto(
                        rf.factId(),
                        rf.factText(),
                        rf.pubStatus(),
                        "SPECIES",
                        speciesId,
                        targetRefNums.getOrDefault("FACT:" + rf.factId(), List.of()),
                        targetCitIds.getOrDefault("FACT:" + rf.factId(), List.of())
                )).toList();

        List<OccurrenceDto> occurrences = rawOccs.stream()
                .map(ro -> new OccurrenceDto(
                        ro.occurrenceId(),
                        ro.ecosystemId(),
                        ro.ecosystemName(),
                        ro.intervalId(),
                        ro.intervalName(),
                        ro.temporalExtent(),
                        ro.regionId(),
                        ro.regionName(),
                        ro.status(),
                        targetRefNums.getOrDefault("OCCURRENCE:" + ro.occurrenceId(), List.of()),
                        targetCitIds.getOrDefault("OCCURRENCE:" + ro.occurrenceId(), List.of())
                )).toList();

        List<InteractionEdgeDto> interactions = rawInts.stream()
                .map(ri -> new InteractionEdgeDto(
                        ri.interactionId(),
                        ri.direction(),
                        ri.srcId(),
                        ri.srcSci(),
                        ri.srcCommon(),
                        ri.srcStatus(),
                        ri.tgtId(),
                        ri.tgtSci(),
                        ri.tgtCommon(),
                        ri.tgtStatus(),
                        ri.relType(),
                        ri.evidenceStatus(),
                        ri.ecoId(),
                        ri.ecoName(),
                        ri.intvId(),
                        ri.intvName(),
                        ri.tempExtent(),
                        intFactsMap.getOrDefault(ri.interactionId(), List.of()),
                        targetRefNums.getOrDefault("INTERACTION:" + ri.interactionId(), List.of()),
                        targetCitIds.getOrDefault("INTERACTION:" + ri.interactionId(), List.of())
                )).toList();

        // 7. Auto-link dictionary for turning terms inside fact prose into Wikipedia links!
        Map<String, WikiLinkTarget> linkMap = new LinkedHashMap<>();
        for (TaxonCrumb tc : lineage) {
            if (tc.taxonName().length() >= 4) {
                linkMap.putIfAbsent(tc.taxonName(), new WikiLinkTarget(tc.taxonName(), "taxon", tc.taxonId()));
            }
        }
        for (InteractionEdgeDto ie : interactions) {
            if (ie.sourceSpeciesId() != speciesId) {
                linkMap.putIfAbsent(ie.sourceScientificName(),
                        new WikiLinkTarget(ie.sourceScientificName(), "species", ie.sourceSpeciesId()));
            }
            if (ie.targetSpeciesId() != speciesId) {
                linkMap.putIfAbsent(ie.targetScientificName(),
                        new WikiLinkTarget(ie.targetScientificName(), "species", ie.targetSpeciesId()));
            }
        }
        for (OccurrenceDto occ : occurrences) {
            linkMap.putIfAbsent(occ.ecosystemName(), new WikiLinkTarget(occ.ecosystemName(), "ecosystem", occ.ecosystemId()));
            linkMap.putIfAbsent(occ.regionName(), new WikiLinkTarget(occ.regionName(), "region", occ.regionId()));
            linkMap.putIfAbsent(occ.intervalName(), new WikiLinkTarget(occ.intervalName(), "interval", occ.intervalId()));
        }
        for (SpeciesSummary sib : siblings) {
            linkMap.putIfAbsent(sib.scientificName(), new WikiLinkTarget(sib.scientificName(), "species", sib.speciesId()));
        }
        // Sort longest terms first so "Tyrannosaurus rex" matches before "Tyrannosaurus"
        List<WikiLinkTarget> autoLinks = linkMap.values().stream()
                .sorted(Comparator.comparingInt((WikiLinkTarget w) -> w.term().length()).reversed())
                .toList();

        List<SpeciesMediaItem> media = jdbc.sql("""
            SELECT media_id, image_url, COALESCE(thumb_url, image_url) AS thumb_url,
                   media_role, caption, attribution, license_code, source_url,
                   source_provider, width_px, height_px, is_primary
            FROM species_media
            WHERE species_id = :speciesId
            ORDER BY is_primary DESC, display_order ASC, media_id ASC
            """)
                .param("speciesId", speciesId)
                .query((rs, rn) -> new SpeciesMediaItem(
                        rs.getLong("media_id"),
                        rs.getString("image_url"),
                        rs.getString("thumb_url"),
                        rs.getString("media_role"),
                        rs.getString("caption"),
                        rs.getString("attribution"),
                        rs.getString("license_code"),
                        rs.getString("source_url"),
                        rs.getString("source_provider"),
                        rs.getObject("width_px", Integer.class),
                        rs.getObject("height_px", Integer.class),
                        rs.getBoolean("is_primary")
                )).list();
        SpeciesMediaItem primaryMedia = media.isEmpty() ? null : media.get(0);

        return new SpeciesArticleDto(
                base.id(),
                base.scientificName(),
                primaryCommonName,
                base.lifeStatus(),
                base.genusId(),
                base.genusName(),
                base.createdAt(),
                base.updatedAt(),
                lineage,
                siblings,
                commonNames,
                occurrences,
                interactions,
                facts,
                collections,
                targetRefNums.getOrDefault("SPECIES:" + speciesId, List.of()),
                targetCitIds.getOrDefault("SPECIES:" + speciesId, List.of()),
                references,
                autoLinks,
                primaryMedia,
                media
        );
    }

    public List<CoOccurringSpeciesDto> getCoOccurringSpecies(long speciesId, Long ecosystemId, Long regionId, int limit) {
        String sql = """
            SELECT DISTINCT ON (s.species_id)
                s.species_id,
                s.scientific_name,
                (SELECT scn.common_name FROM species_common_names scn
                 WHERE scn.species_id = s.species_id AND scn.language = 'en'
                 ORDER BY scn.common_name_id LIMIT 1) AS common_name,
                s.life_status,
                so.ecosystem_id,
                e.ecosystem_name,
                so.region_id,
                r.region_name,
                so.interval_id,
                ti.interval_name,
                so.occurrence_status
            FROM species_occurrences so
            JOIN species_occurrences my_occ
              ON my_occ.species_id = :speciesId
             AND my_occ.ecosystem_id = so.ecosystem_id
             AND my_occ.region_id = so.region_id
            JOIN animal_species s ON s.species_id = so.species_id
            JOIN ecosystems e ON e.ecosystem_id = so.ecosystem_id
            JOIN geographic_regions r ON r.region_id = so.region_id
            JOIN time_intervals ti ON ti.interval_id = so.interval_id
            WHERE so.species_id <> :speciesId
              AND (:ecosystemId::BIGINT IS NULL OR so.ecosystem_id = :ecosystemId::BIGINT)
              AND (:regionId::BIGINT IS NULL OR so.region_id = :regionId::BIGINT)
            ORDER BY s.species_id,
                     CASE WHEN my_occ.interval_id = so.interval_id THEN 0 ELSE 1 END
            LIMIT :limit
            """;
        return jdbc.sql(sql)
                .param("speciesId", speciesId)
                .param("ecosystemId", ecosystemId)
                .param("regionId", regionId)
                .param("limit", Math.min(Math.max(limit, 1), 100))
                .query((rs, rn) -> new CoOccurringSpeciesDto(
                        rs.getLong("species_id"),
                        rs.getString("scientific_name"),
                        rs.getString("common_name"),
                        rs.getString("life_status"),
                        rs.getLong("ecosystem_id"),
                        rs.getString("ecosystem_name"),
                        rs.getLong("region_id"),
                        rs.getString("region_name"),
                        rs.getLong("interval_id"),
                        rs.getString("interval_name"),
                        rs.getString("occurrence_status")
                )).list();
    }

    @Transactional
    public long createSpecies(SpeciesUpsertRequest req) {
        long speciesId = jdbc.sql("""
            INSERT INTO animal_species (genus_id, scientific_name, life_status)
            VALUES (:genusId, :scientificName, :lifeStatus)
            RETURNING species_id
            """)
                .param("genusId", req.genusId())
                .param("scientificName", req.scientificName().trim())
                .param("lifeStatus", req.lifeStatus().trim())
                .query(Long.class)
                .single();

        if (req.initialCommonNameEn() != null && !req.initialCommonNameEn().isBlank()) {
            jdbc.sql("""
                INSERT INTO species_common_names (species_id, common_name, language)
                VALUES (:speciesId, :commonName, 'en')
                """)
                    .param("speciesId", speciesId)
                    .param("commonName", req.initialCommonNameEn().trim())
                    .update();
        }

        if (req.initialLeadFact() != null && !req.initialLeadFact().isBlank()) {
            long factId = jdbc.sql("""
                INSERT INTO interesting_facts (fact_text, publication_status)
                VALUES (:factText, 'PUBLISHED')
                RETURNING fact_id
                """)
                    .param("factText", req.initialLeadFact().trim())
                    .query(Long.class)
                    .single();

            jdbc.sql("""
                INSERT INTO fact_subjects (fact_id, species_id)
                VALUES (:factId, :speciesId)
                """)
                    .param("factId", factId)
                    .param("speciesId", speciesId)
                    .update();

            if (req.initialSourceId() != null) {
                jdbc.sql("""
                    INSERT INTO entity_citations (source_id, fact_id)
                    VALUES (:sourceId, :factId)
                    """)
                        .param("sourceId", req.initialSourceId())
                        .param("factId", factId)
                        .update();
            }
        }

        if (req.initialSourceId() != null) {
            jdbc.sql("""
                INSERT INTO entity_citations (source_id, species_id)
                VALUES (:sourceId, :speciesId)
                ON CONFLICT DO NOTHING
                """)
                    .param("sourceId", req.initialSourceId())
                    .param("speciesId", speciesId)
                    .update();
        }

        return speciesId;
    }

    @Transactional
    public void updateSpecies(long speciesId, SpeciesUpsertRequest req) {
        int updated = jdbc.sql("""
            UPDATE animal_species
            SET genus_id = :genusId,
                scientific_name = :scientificName,
                life_status = :lifeStatus
            WHERE species_id = :speciesId
            """)
                .param("genusId", req.genusId())
                .param("scientificName", req.scientificName().trim())
                .param("lifeStatus", req.lifeStatus().trim())
                .param("speciesId", speciesId)
                .update();
        if (updated == 0) {
            throw new ResourceNotFoundException("Species not found: " + speciesId);
        }
    }

    @Transactional
    public CommonNameDto addCommonName(long speciesId, CommonNameCreateRequest req) {
        long id = jdbc.sql("""
            INSERT INTO species_common_names (species_id, common_name, language)
            VALUES (:speciesId, :commonName, :language)
            RETURNING common_name_id
            """)
                .param("speciesId", speciesId)
                .param("commonName", req.commonName().trim())
                .param("language", req.language().trim().toLowerCase())
                .query(Long.class)
                .single();
        return new CommonNameDto(id, req.commonName().trim(), req.language().trim().toLowerCase());
    }

    @Transactional
    public void deleteCommonName(long speciesId, long commonNameId) {
        int deleted = jdbc.sql("""
            DELETE FROM species_common_names
            WHERE common_name_id = :id AND species_id = :speciesId
            """).param("id", commonNameId).param("speciesId", speciesId).update();
        if (deleted == 0) {
            throw new ResourceNotFoundException("Common name not found: " + commonNameId);
        }
    }

    @Transactional
    public long addOccurrence(long speciesId, OccurrenceCreateRequest req) {
        long occId = jdbc.sql("""
            INSERT INTO species_occurrences (species_id, ecosystem_id, interval_id, region_id, occurrence_status)
            VALUES (:speciesId, :ecosystemId, :intervalId, :regionId, :status)
            RETURNING occurrence_id
            """)
                .param("speciesId", speciesId)
                .param("ecosystemId", req.ecosystemId())
                .param("intervalId", req.intervalId())
                .param("regionId", req.regionId())
                .param("status", req.occurrenceStatus().trim())
                .query(Long.class)
                .single();

        if (req.citationSourceId() != null) {
            jdbc.sql("""
                INSERT INTO entity_citations (source_id, occurrence_id)
                VALUES (:sourceId, :occId)
                ON CONFLICT DO NOTHING
                """)
                    .param("sourceId", req.citationSourceId())
                    .param("occId", occId)
                    .update();
        }
        return occId;
    }

    @Transactional
    public void deleteOccurrence(long speciesId, long occurrenceId) {
        int deleted = jdbc.sql("""
            DELETE FROM species_occurrences
            WHERE occurrence_id = :occId AND species_id = :speciesId
            """).param("occId", occurrenceId).param("speciesId", speciesId).update();
        if (deleted == 0) {
            throw new ResourceNotFoundException("Occurrence not found: " + occurrenceId);
        }
    }

    @Transactional
    public void addCollectionMembership(long speciesId, long collectionId) {
        jdbc.sql("""
            INSERT INTO species_collection_items (species_id, collection_id)
            VALUES (:speciesId, :collectionId)
            ON CONFLICT DO NOTHING
            """)
                .param("speciesId", speciesId)
                .param("collectionId", collectionId)
                .update();
    }

    @Transactional
    public void removeCollectionMembership(long speciesId, long collectionId) {
        jdbc.sql("""
            DELETE FROM species_collection_items
            WHERE species_id = :speciesId AND collection_id = :collectionId
            """)
                .param("speciesId", speciesId)
                .param("collectionId", collectionId)
                .update();
    }
}
