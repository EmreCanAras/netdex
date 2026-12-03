package com.netdex.repository;

import com.netdex.dto.ContributionDtos.InteractionCreateRequest;
import com.netdex.dto.WikiDtos.*;
import com.netdex.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Repository
public class NetworkJdbcRepository {

    private final JdbcClient jdbc;

    public NetworkJdbcRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public NetworkGraphDto getSpeciesEgoNetwork(
            long speciesId,
            int hops,
            String relationshipType,
            String evidenceStatus,
            Long ecosystemId
    ) {
        int clampedHops = Math.min(Math.max(hops, 1), 2);
        Set<Long> hop0 = Set.of(speciesId);

        // Fetch 1-hop edges
        List<RawLink> hop1Links = queryEdgesForSpeciesSet(hop0, relationshipType, evidenceStatus, ecosystemId, 120);
        Set<Long> hop1Nodes = new LinkedHashSet<>();
        for (RawLink rl : hop1Links) {
            if (rl.srcId != speciesId) hop1Nodes.add(rl.srcId);
            if (rl.tgtId != speciesId) hop1Nodes.add(rl.tgtId);
        }

        Map<Long, RawLink> linkById = new LinkedHashMap<>();
        for (RawLink rl : hop1Links) {
            linkById.put(rl.id, rl);
        }

        Set<Long> hop2Nodes = new LinkedHashSet<>();
        if (clampedHops >= 2 && !hop1Nodes.isEmpty()) {
            List<RawLink> hop2Links = queryEdgesForSpeciesSet(hop1Nodes, relationshipType, evidenceStatus, ecosystemId, 180);
            for (RawLink rl : hop2Links) {
                linkById.putIfAbsent(rl.id, rl);
                if (!hop0.contains(rl.srcId) && !hop1Nodes.contains(rl.srcId)) hop2Nodes.add(rl.srcId);
                if (!hop0.contains(rl.tgtId) && !hop1Nodes.contains(rl.tgtId)) hop2Nodes.add(rl.tgtId);
            }
        }

        Set<Long> allSpeciesIds = new LinkedHashSet<>();
        allSpeciesIds.add(speciesId);
        allSpeciesIds.addAll(hop1Nodes);
        allSpeciesIds.addAll(hop2Nodes);

        Map<Long, Integer> hopMap = new HashMap<>();
        hopMap.put(speciesId, 0);
        hop1Nodes.forEach(id -> hopMap.put(id, 1));
        hop2Nodes.forEach(id -> hopMap.put(id, 2));

        return assembleGraph("SPECIES_EGO", speciesId, ecosystemId, allSpeciesIds, new ArrayList<>(linkById.values()), hopMap);
    }

    public NetworkGraphDto getEcosystemNetwork(long ecosystemId, String relationshipType, String evidenceStatus) {
        String sql = """
            SELECT
                ven.interaction_id,
                ven.source_species_id,
                ven.target_species_id,
                ven.relationship_type,
                ven.evidence_status,
                ven.ecosystem_id,
                ven.ecosystem_name,
                ven.interval_id,
                ven.interval_name
            FROM v_ecological_network ven
            WHERE ven.ecosystem_id = :ecosystemId
              AND (:relType::TEXT IS NULL OR ven.relationship_type = :relType::TEXT)
              AND (:evStatus::TEXT IS NULL OR ven.evidence_status = :evStatus::TEXT)
            ORDER BY ven.interaction_id ASC
            LIMIT 220
            """;
        List<RawLink> links = jdbc.sql(sql)
                .param("ecosystemId", ecosystemId)
                .param("relType", blankToNull(relationshipType))
                .param("evStatus", blankToNull(evidenceStatus))
                .query(this::mapRawLink)
                .list();

        Set<Long> speciesIds = new LinkedHashSet<>();
        for (RawLink rl : links) {
            speciesIds.add(rl.srcId);
            speciesIds.add(rl.tgtId);
        }
        return assembleGraph("ECOSYSTEM", null, ecosystemId, speciesIds, links, Map.of());
    }

    public NetworkGraphDto getCollectionNetwork(long collectionId) {
        String sql = """
            SELECT
                ven.interaction_id,
                ven.source_species_id,
                ven.target_species_id,
                ven.relationship_type,
                ven.evidence_status,
                ven.ecosystem_id,
                ven.ecosystem_name,
                ven.interval_id,
                ven.interval_name
            FROM v_ecological_network ven
            WHERE EXISTS (
                SELECT 1 FROM species_collection_items sci1
                WHERE sci1.collection_id = :collId AND sci1.species_id = ven.source_species_id
            )
               OR EXISTS (
                SELECT 1 FROM species_collection_items sci2
                WHERE sci2.collection_id = :collId AND sci2.species_id = ven.target_species_id
            )
            ORDER BY ven.interaction_id ASC
            LIMIT 180
            """;
        List<RawLink> links = jdbc.sql(sql)
                .param("collId", collectionId)
                .query(this::mapRawLink)
                .list();

        Set<Long> speciesIds = new LinkedHashSet<>();
        for (RawLink rl : links) {
            speciesIds.add(rl.srcId);
            speciesIds.add(rl.tgtId);
        }
        return assembleGraph("COLLECTION", null, null, speciesIds, links, Map.of());
    }

    public NetworkGraphDto getGlobalNetwork(
            String relationshipType,
            String evidenceStatus,
            Long ecosystemId,
            Long intervalId,
            int maxEdges
    ) {
        int clamped = Math.min(Math.max(maxEdges, 20), 260);
        String sql = """
            WITH degree_rank AS (
                SELECT s.species_id,
                       (SELECT COUNT(*) FROM ecological_interactions ei
                        WHERE ei.source_species_id = s.species_id OR ei.target_species_id = s.species_id) AS deg
                FROM animal_species s
            )
            SELECT
                ven.interaction_id,
                ven.source_species_id,
                ven.target_species_id,
                ven.relationship_type,
                ven.evidence_status,
                ven.ecosystem_id,
                ven.ecosystem_name,
                ven.interval_id,
                ven.interval_name
            FROM v_ecological_network ven
            JOIN degree_rank dr1 ON dr1.species_id = ven.source_species_id
            JOIN degree_rank dr2 ON dr2.species_id = ven.target_species_id
            WHERE (:relType::TEXT IS NULL OR ven.relationship_type = :relType::TEXT)
              AND (:evStatus::TEXT IS NULL OR ven.evidence_status = :evStatus::TEXT)
              AND (:ecoId::BIGINT IS NULL OR ven.ecosystem_id = :ecoId::BIGINT)
              AND (:intvId::BIGINT IS NULL OR ven.interval_id = :intvId::BIGINT)
            ORDER BY (dr1.deg + dr2.deg) DESC, ven.interaction_id ASC
            LIMIT :maxEdges
            """;
        List<RawLink> links = jdbc.sql(sql)
                .param("relType", blankToNull(relationshipType))
                .param("evStatus", blankToNull(evidenceStatus))
                .param("ecoId", ecosystemId)
                .param("intvId", intervalId)
                .param("maxEdges", clamped)
                .query(this::mapRawLink)
                .list();

        Set<Long> speciesIds = new LinkedHashSet<>();
        for (RawLink rl : links) {
            speciesIds.add(rl.srcId);
            speciesIds.add(rl.tgtId);
        }
        return assembleGraph("GLOBAL", null, ecosystemId, speciesIds, links, Map.of());
    }

    @Transactional
    public long createInteraction(InteractionCreateRequest req) {
        if (Objects.equals(req.sourceSpeciesId(), req.targetSpeciesId())) {
            throw new IllegalArgumentException("A species cannot have an ecological interaction with itself.");
        }

        long interactionId = jdbc.sql("""
            INSERT INTO ecological_interactions (
                source_species_id, target_species_id, ecosystem_id, interval_id, relationship_type, evidence_status
            ) VALUES (
                :srcId, :tgtId, :ecoId, :intvId, :relType, :evStatus
            ) RETURNING interaction_id
            """)
                .param("srcId", req.sourceSpeciesId())
                .param("tgtId", req.targetSpeciesId())
                .param("ecoId", req.ecosystemId())
                .param("intvId", req.intervalId())
                .param("relType", req.relationshipType().trim())
                .param("evStatus", req.evidenceStatus().trim())
                .query(Long.class)
                .single();

        if (req.interactionFactText() != null && !req.interactionFactText().isBlank()) {
            long factId = jdbc.sql("""
                INSERT INTO interesting_facts (fact_text, publication_status)
                VALUES (:text, 'PUBLISHED')
                RETURNING fact_id
                """)
                    .param("text", req.interactionFactText().trim())
                    .query(Long.class)
                    .single();

            jdbc.sql("""
                INSERT INTO fact_subjects (fact_id, interaction_id)
                VALUES (:factId, :intId)
                """)
                    .param("factId", factId)
                    .param("intId", interactionId)
                    .update();
        }

        if (req.citationSourceId() != null) {
            jdbc.sql("""
                INSERT INTO entity_citations (source_id, interaction_id)
                VALUES (:sourceId, :intId)
                ON CONFLICT DO NOTHING
                """)
                    .param("sourceId", req.citationSourceId())
                    .param("intId", interactionId)
                    .update();
        }

        return interactionId;
    }

    @Transactional
    public void deleteInteraction(long interactionId) {
        int deleted = jdbc.sql("DELETE FROM ecological_interactions WHERE interaction_id = :id")
                .param("id", interactionId)
                .update();
        if (deleted == 0) {
            throw new ResourceNotFoundException("Interaction not found: " + interactionId);
        }
    }

    private List<RawLink> queryEdgesForSpeciesSet(
            Set<Long> speciesIds,
            String relationshipType,
            String evidenceStatus,
            Long ecosystemId,
            int limit
    ) {
        if (speciesIds.isEmpty()) return List.of();
        String sql = """
            SELECT
                ven.interaction_id,
                ven.source_species_id,
                ven.target_species_id,
                ven.relationship_type,
                ven.evidence_status,
                ven.ecosystem_id,
                ven.ecosystem_name,
                ven.interval_id,
                ven.interval_name
            FROM v_ecological_network ven
            WHERE (ven.source_species_id IN (:ids) OR ven.target_species_id IN (:ids))
              AND (:relType::TEXT IS NULL OR ven.relationship_type = :relType::TEXT)
              AND (:evStatus::TEXT IS NULL OR ven.evidence_status = :evStatus::TEXT)
              AND (:ecoId::BIGINT IS NULL OR ven.ecosystem_id = :ecoId::BIGINT)
            ORDER BY ven.interaction_id ASC
            LIMIT :limit
            """;
        return jdbc.sql(sql)
                .param("ids", speciesIds)
                .param("relType", blankToNull(relationshipType))
                .param("evStatus", blankToNull(evidenceStatus))
                .param("ecoId", ecosystemId)
                .param("limit", limit)
                .query(this::mapRawLink)
                .list();
    }

    private NetworkGraphDto assembleGraph(
            String mode,
            Long focusSpeciesId,
            Long focusEcosystemId,
            Set<Long> speciesIds,
            List<RawLink> rawLinks,
            Map<Long, Integer> hopMap
    ) {
        if (speciesIds.isEmpty()) {
            return new NetworkGraphDto(mode, focusSpeciesId, focusEcosystemId, List.of(), List.of());
        }

        Map<Long, Integer> degreeInSubgraph = new HashMap<>();
        for (RawLink rl : rawLinks) {
            degreeInSubgraph.merge(rl.srcId, 1, Integer::sum);
            degreeInSubgraph.merge(rl.tgtId, 1, Integer::sum);
        }

        List<NetworkNodeDto> nodes = jdbc.sql("""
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
                ) AS common_name,
                v.life_status,
                COALESCE(v.parent_taxon_name, v.genus_name, 'Animalia') AS group_name
            FROM v_species_full_profile v
            WHERE v.species_id IN (:ids)
            ORDER BY v.scientific_name ASC
            """)
                .param("ids", speciesIds)
                .query((rs, rn) -> {
                    long sid = rs.getLong("species_id");
                    return new NetworkNodeDto(
                            sid,
                            rs.getString("scientific_name"),
                            rs.getString("common_name"),
                            rs.getString("life_status"),
                            rs.getString("group_name"),
                            degreeInSubgraph.getOrDefault(sid, 0),
                            hopMap.getOrDefault(sid, 1)
                    );
                }).list();

        Map<Long, String> factNotes = new HashMap<>();
        Map<Long, List<ReferenceSourceDto>> sourcesByInt = new HashMap<>();

        if (!rawLinks.isEmpty()) {
            List<Long> intIds = rawLinks.stream().map(RawLink::id).toList();
            jdbc.sql("""
                SELECT fs.interaction_id, f.fact_text
                FROM fact_subjects fs
                JOIN interesting_facts f ON f.fact_id = fs.fact_id
                WHERE fs.interaction_id IN (:intIds)
                  AND f.publication_status = 'PUBLISHED'
                """)
                    .param("intIds", intIds)
                    .query((rs, rn) -> {
                        factNotes.putIfAbsent(rs.getLong("interaction_id"), rs.getString("fact_text"));
                        return null;
                    }).list();

            jdbc.sql("""
                SELECT ec.interaction_id, rs.source_id, rs.title, rs.citation_details
                FROM entity_citations ec
                JOIN reference_sources rs ON rs.source_id = ec.source_id
                WHERE ec.interaction_id IN (:intIds)
                ORDER BY ec.citation_id ASC
                """)
                    .param("intIds", intIds)
                    .query((rs, rn) -> {
                        sourcesByInt.computeIfAbsent(rs.getLong("interaction_id"), k -> new ArrayList<>())
                                .add(new ReferenceSourceDto(
                                        rs.getLong("source_id"),
                                        rs.getString("title"),
                                        rs.getString("citation_details"),
                                        1
                                ));
                        return null;
                    }).list();
        }

        List<NetworkLinkDto> links = rawLinks.stream()
                .map(rl -> new NetworkLinkDto(
                        rl.id,
                        rl.srcId,
                        rl.tgtId,
                        rl.relType,
                        rl.evStatus,
                        rl.ecoId,
                        rl.ecoName,
                        rl.intvId,
                        rl.intvName,
                        factNotes.get(rl.id),
                        sourcesByInt.getOrDefault(rl.id, List.of())
                )).toList();

        return new NetworkGraphDto(mode, focusSpeciesId, focusEcosystemId, nodes, links);
    }

    private record RawLink(
            long id, long srcId, long tgtId, String relType, String evStatus,
            Long ecoId, String ecoName, Long intvId, String intvName
    ) {}

    private RawLink mapRawLink(java.sql.ResultSet rs, int rn) throws java.sql.SQLException {
        return new RawLink(
                rs.getLong("interaction_id"),
                rs.getLong("source_species_id"),
                rs.getLong("target_species_id"),
                rs.getString("relationship_type"),
                rs.getString("evidence_status"),
                rs.getObject("ecosystem_id", Long.class),
                rs.getString("ecosystem_name"),
                rs.getObject("interval_id", Long.class),
                rs.getString("interval_name")
        );
    }

    private String blankToNull(String val) {
        return (val == null || val.isBlank() || "ALL".equalsIgnoreCase(val)) ? null : val.trim();
    }
}
