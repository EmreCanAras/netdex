package com.netdex.repository;

import com.netdex.dto.WikiDtos.*;
import com.netdex.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class PortalJdbcRepository {

    private final JdbcClient jdbc;
    private final WikiHomeJdbcRepository homeRepo;
    private final SpeciesJdbcRepository speciesRepo;
    private final NetworkJdbcRepository networkRepo;

    public PortalJdbcRepository(
            JdbcClient jdbc,
            WikiHomeJdbcRepository homeRepo,
            SpeciesJdbcRepository speciesRepo,
            NetworkJdbcRepository networkRepo
    ) {
        this.jdbc = jdbc;
        this.homeRepo = homeRepo;
        this.speciesRepo = speciesRepo;
        this.networkRepo = networkRepo;
    }

    public HabitatAtlasDto getHabitatAtlas() {
        List<EcosystemSummary> ecosystems = homeRepo.getAllEcosystemSummaries();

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
            ORDER BY r.region_id ASC
            """).query((rs, rn) -> new RegionSummary(
                rs.getLong("region_id"),
                rs.getString("region_name"),
                rs.getLong("sp_cnt"),
                rs.getLong("ext_cnt"),
                rs.getLong("thr_cnt"),
                rs.getLong("eco_cnt")
        )).list();

        List<HabitatMatrixCell> matrix = jdbc.sql("""
            SELECT
                so.ecosystem_id,
                so.region_id,
                COUNT(DISTINCT so.species_id) AS sp_cnt,
                COUNT(DISTINCT CASE WHEN so.occurrence_status = 'CONFIRMED' THEN so.species_id END) AS conf_cnt,
                COUNT(DISTINCT CASE WHEN so.occurrence_status = 'INTRODUCED' THEN so.species_id END) AS intro_cnt,
                COUNT(DISTINCT CASE WHEN s.life_status = 'EXTINCT' THEN so.species_id END) AS fossil_cnt
            FROM species_occurrences so
            JOIN animal_species s ON s.species_id = so.species_id
            GROUP BY so.ecosystem_id, so.region_id
            ORDER BY so.ecosystem_id ASC, so.region_id ASC
            """).query((rs, rn) -> new HabitatMatrixCell(
                rs.getLong("ecosystem_id"),
                rs.getLong("region_id"),
                rs.getLong("sp_cnt"),
                rs.getLong("conf_cnt"),
                rs.getLong("intro_cnt"),
                rs.getLong("fossil_cnt")
        )).list();

        return new HabitatAtlasDto(ecosystems, regions, matrix);
    }

    public List<CoOccurringSpeciesDto> getNicheOccurrences(Long ecosystemId, Long regionId, String occurrenceStatus) {
        String sql = """
            SELECT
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
            JOIN animal_species s ON s.species_id = so.species_id
            JOIN ecosystems e ON e.ecosystem_id = so.ecosystem_id
            JOIN geographic_regions r ON r.region_id = so.region_id
            JOIN time_intervals ti ON ti.interval_id = so.interval_id
            WHERE (:ecoId::BIGINT IS NULL OR so.ecosystem_id = :ecoId::BIGINT)
              AND (:regId::BIGINT IS NULL OR so.region_id = :regId::BIGINT)
              AND (:status::TEXT IS NULL OR so.occurrence_status = :status::TEXT)
            ORDER BY s.scientific_name ASC, ti.interval_id ASC
            LIMIT 150
            """;
        return jdbc.sql(sql)
                .param("ecoId", ecosystemId)
                .param("regId", regionId)
                .param("status", (occurrenceStatus == null || occurrenceStatus.isBlank()) ? null : occurrenceStatus)
                .query(this::mapCoOccurring)
                .list();
    }

    public EcosystemArticleDto getEcosystemArticle(long ecosystemId) {
        record BaseEco(long id, String name, String desc) {}
        BaseEco base = jdbc.sql("SELECT ecosystem_id, ecosystem_name, description FROM ecosystems WHERE ecosystem_id = :id")
                .param("id", ecosystemId)
                .query((rs, rn) -> new BaseEco(rs.getLong("ecosystem_id"), rs.getString("ecosystem_name"), rs.getString("description")))
                .optional()
                .orElseThrow(() -> new ResourceNotFoundException("Ecosystem not found: " + ecosystemId));

        List<CuratedFactDto> facts = jdbc.sql("""
            SELECT f.fact_id, f.fact_text, f.publication_status
            FROM interesting_facts f
            JOIN fact_subjects fs ON fs.fact_id = f.fact_id
            WHERE fs.ecosystem_id = :id
            ORDER BY f.fact_id ASC
            """).param("id", ecosystemId)
                .query((rs, rn) -> new CuratedFactDto(
                        rs.getLong("fact_id"),
                        rs.getString("fact_text"),
                        rs.getString("publication_status"),
                        "ECOSYSTEM",
                        ecosystemId,
                        List.of(),
                        List.of()
                )).list();

        List<RegionSummary> regionsPresent = jdbc.sql("""
            SELECT
                r.region_id,
                r.region_name,
                COUNT(DISTINCT so.species_id) AS sp_cnt,
                COUNT(DISTINCT CASE WHEN s.life_status = 'EXTINCT' THEN s.species_id END) AS ext_cnt,
                COUNT(DISTINCT CASE WHEN s.life_status IN ('CRITICALLY_ENDANGERED','ENDANGERED','VULNERABLE') THEN s.species_id END) AS thr_cnt,
                1 AS eco_cnt
            FROM species_occurrences so
            JOIN geographic_regions r ON r.region_id = so.region_id
            JOIN animal_species s ON s.species_id = so.species_id
            WHERE so.ecosystem_id = :id
            GROUP BY r.region_id, r.region_name
            ORDER BY sp_cnt DESC, r.region_name ASC
            """).param("id", ecosystemId)
                .query((rs, rn) -> new RegionSummary(
                        rs.getLong("region_id"),
                        rs.getString("region_name"),
                        rs.getLong("sp_cnt"),
                        rs.getLong("ext_cnt"),
                        rs.getLong("thr_cnt"),
                        rs.getLong("eco_cnt")
                )).list();

        List<SpeciesSummary> residents = speciesRepo.listSpecies(
                null, null, null, ecosystemId, null, null, null, "interactions", 80, 0
        );

        NetworkGraphDto foodWeb = networkRepo.getEcosystemNetwork(ecosystemId, null, null);

        List<CitationRef> refs = jdbc.sql("""
            SELECT ec.citation_id, rs.source_id, rs.title, rs.citation_details
            FROM entity_citations ec
            JOIN reference_sources rs ON rs.source_id = ec.source_id
            WHERE ec.ecosystem_id = :id
            ORDER BY ec.citation_id ASC
            """).param("id", ecosystemId)
                .query((rs, rn) -> new CitationRef(
                        rs.getLong("citation_id"),
                        rs.getLong("source_id"),
                        rn + 1,
                        rs.getString("title"),
                        rs.getString("citation_details"),
                        "ECOSYSTEM",
                        ecosystemId
                )).list();

        return new EcosystemArticleDto(
                base.id(), base.name(), base.desc(), facts, regionsPresent, residents, foodWeb, refs
        );
    }

    public RegionArticleDto getRegionArticle(long regionId) {
        String regionName = jdbc.sql("SELECT region_name FROM geographic_regions WHERE region_id = :id")
                .param("id", regionId)
                .query(String.class)
                .optional()
                .orElseThrow(() -> new ResourceNotFoundException("Region not found: " + regionId));

        List<EcosystemSummary> ecosystems = jdbc.sql("""
            SELECT
                e.ecosystem_id,
                e.ecosystem_name,
                e.description,
                COUNT(DISTINCT so.species_id) AS species_count,
                (SELECT COUNT(*) FROM ecological_interactions ei WHERE ei.ecosystem_id = e.ecosystem_id) AS interaction_count
            FROM species_occurrences so
            JOIN ecosystems e ON e.ecosystem_id = so.ecosystem_id
            WHERE so.region_id = :id
            GROUP BY e.ecosystem_id, e.ecosystem_name, e.description
            ORDER BY species_count DESC, e.ecosystem_id ASC
            """).param("id", regionId)
                .query((rs, rn) -> new EcosystemSummary(
                        rs.getLong("ecosystem_id"),
                        rs.getString("ecosystem_name"),
                        rs.getString("description"),
                        rs.getLong("species_count"),
                        rs.getLong("interaction_count")
                )).list();

        List<CoOccurringSpeciesDto> occurrences = getNicheOccurrences(null, regionId, null);
        return new RegionArticleDto(regionId, regionName, ecosystems, occurrences);
    }

    public IntervalArticleDto getIntervalArticle(long intervalId) {
        record BaseIntv(long id, String name, String extent) {}
        BaseIntv base = jdbc.sql("SELECT interval_id, interval_name, temporal_extent FROM time_intervals WHERE interval_id = :id")
                .param("id", intervalId)
                .query((rs, rn) -> new BaseIntv(rs.getLong("interval_id"), rs.getString("interval_name"), rs.getString("temporal_extent")))
                .optional()
                .orElseThrow(() -> new ResourceNotFoundException("Time interval not found: " + intervalId));

        List<EcosystemSummary> ecosystems = jdbc.sql("""
            SELECT
                e.ecosystem_id,
                e.ecosystem_name,
                e.description,
                COUNT(DISTINCT so.species_id) AS species_count,
                (SELECT COUNT(*) FROM ecological_interactions ei
                 WHERE ei.ecosystem_id = e.ecosystem_id AND ei.interval_id = :id) AS interaction_count
            FROM species_occurrences so
            JOIN ecosystems e ON e.ecosystem_id = so.ecosystem_id
            WHERE so.interval_id = :id
            GROUP BY e.ecosystem_id, e.ecosystem_name, e.description
            ORDER BY species_count DESC
            """).param("id", intervalId)
                .query((rs, rn) -> new EcosystemSummary(
                        rs.getLong("ecosystem_id"),
                        rs.getString("ecosystem_name"),
                        rs.getString("description"),
                        rs.getLong("species_count"),
                        rs.getLong("interaction_count")
                )).list();

        List<CoOccurringSpeciesDto> occurrences = jdbc.sql("""
            SELECT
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
            JOIN animal_species s ON s.species_id = so.species_id
            JOIN ecosystems e ON e.ecosystem_id = so.ecosystem_id
            JOIN geographic_regions r ON r.region_id = so.region_id
            JOIN time_intervals ti ON ti.interval_id = so.interval_id
            WHERE so.interval_id = :id
            ORDER BY s.scientific_name ASC
            LIMIT 150
            """).param("id", intervalId).query(this::mapCoOccurring).list();

        List<InteractionEdgeDto> interactions = jdbc.sql("""
            SELECT
                ven.interaction_id,
                ven.source_species_id,
                ven.source_scientific_name,
                (SELECT scn.common_name FROM species_common_names scn
                 WHERE scn.species_id = ven.source_species_id AND scn.language = 'en' LIMIT 1) AS src_common,
                ven.source_life_status,
                ven.target_species_id,
                ven.target_scientific_name,
                (SELECT scn.common_name FROM species_common_names scn
                 WHERE scn.species_id = ven.target_species_id AND scn.language = 'en' LIMIT 1) AS tgt_common,
                ven.target_life_status,
                ven.relationship_type,
                ven.evidence_status,
                ven.ecosystem_id,
                ven.ecosystem_name,
                ven.interval_id,
                ven.interval_name,
                ven.temporal_extent
            FROM v_ecological_network ven
            WHERE ven.interval_id = :id
            ORDER BY ven.interaction_id ASC
            LIMIT 120
            """).param("id", intervalId)
                .query((rs, rn) -> new InteractionEdgeDto(
                        rs.getLong("interaction_id"),
                        "DIRECTED",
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
                        rs.getString("temporal_extent"),
                        List.of(),
                        List.of(),
                        List.of()
                )).list();

        return new IntervalArticleDto(base.id(), base.name(), base.extent(), ecosystems, occurrences, interactions);
    }

    public CollectionArticleDto getCollectionArticle(long collectionId) {
        record BaseColl(long id, String title, String desc) {}
        BaseColl base = jdbc.sql("SELECT collection_id, title, description FROM thematic_collections WHERE collection_id = :id")
                .param("id", collectionId)
                .query((rs, rn) -> new BaseColl(rs.getLong("collection_id"), rs.getString("title"), rs.getString("description")))
                .optional()
                .orElseThrow(() -> new ResourceNotFoundException("Collection not found: " + collectionId));

        List<SpeciesSummary> species = speciesRepo.listSpecies(
                null, null, null, null, null, null, collectionId, "interactions", 180, 0
        );
        NetworkGraphDto network = networkRepo.getCollectionNetwork(collectionId);
        return new CollectionArticleDto(base.id(), base.title(), base.desc(), species, network);
    }

    private CoOccurringSpeciesDto mapCoOccurring(java.sql.ResultSet rs, int rn) throws java.sql.SQLException {
        return new CoOccurringSpeciesDto(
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
        );
    }
}
