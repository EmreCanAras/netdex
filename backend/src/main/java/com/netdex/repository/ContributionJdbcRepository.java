package com.netdex.repository;

import com.netdex.dto.ContributionDtos.*;
import com.netdex.dto.WikiDtos.ReferenceSourceDto;
import com.netdex.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Repository
public class ContributionJdbcRepository {

    private final JdbcClient jdbc;

    public ContributionJdbcRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<ReferenceSourceDto> searchReferenceSources(String q, int limit) {
        String like = (q != null && !q.isBlank()) ? "%" + q.trim() + "%" : null;
        String sql = """
            SELECT
                rs.source_id,
                rs.title,
                rs.citation_details,
                (SELECT COUNT(*) FROM entity_citations ec WHERE ec.source_id = rs.source_id) AS usage_cnt
            FROM reference_sources rs
            WHERE (:like::TEXT IS NULL OR rs.title ILIKE :like::TEXT OR rs.citation_details ILIKE :like::TEXT)
            ORDER BY usage_cnt DESC, rs.source_id ASC
            LIMIT :limit
            """;
        return jdbc.sql(sql)
                .param("like", like)
                .param("limit", Math.min(Math.max(limit, 1), 100))
                .query((rs, rn) -> new ReferenceSourceDto(
                        rs.getLong("source_id"),
                        rs.getString("title"),
                        rs.getString("citation_details"),
                        rs.getLong("usage_cnt")
                )).list();
    }

    @Transactional
    public ReferenceSourceDto createReferenceSource(ReferenceSourceCreateRequest req) {
        long id = jdbc.sql("""
            INSERT INTO reference_sources (title, citation_details)
            VALUES (:title, :details)
            RETURNING source_id
            """)
                .param("title", req.title().trim())
                .param("details", req.citationDetails().trim())
                .query(Long.class)
                .single();
        return new ReferenceSourceDto(id, req.title().trim(), req.citationDetails().trim(), 0);
    }

    /**
     * Enforces the Exclusive Arc constraint on entity_citations:
     * exactly one of (taxon_id, species_id, ecosystem_id, interaction_id, occurrence_id, fact_id) is populated.
     */
    @Transactional
    public long attachCitation(CitationAttachRequest req) {
        String col = switch (req.targetType().trim().toUpperCase()) {
            case "TAXON" -> "taxon_id";
            case "SPECIES" -> "species_id";
            case "ECOSYSTEM" -> "ecosystem_id";
            case "INTERACTION" -> "interaction_id";
            case "OCCURRENCE" -> "occurrence_id";
            case "FACT" -> "fact_id";
            default -> throw new IllegalArgumentException("Unsupported citation targetType: " + req.targetType());
        };

        String sql = "INSERT INTO entity_citations (source_id, " + col + ") VALUES (:sourceId, :targetId) RETURNING citation_id";
        return jdbc.sql(sql)
                .param("sourceId", req.sourceId())
                .param("targetId", req.targetId())
                .query(Long.class)
                .single();
    }

    @Transactional
    public void deleteCitation(long citationId) {
        int deleted = jdbc.sql("DELETE FROM entity_citations WHERE citation_id = :id")
                .param("id", citationId)
                .update();
        if (deleted == 0) {
            throw new ResourceNotFoundException("Citation not found: " + citationId);
        }
    }

    /**
     * Enforces the Exclusive Arc constraint on fact_subjects:
     * exactly one of (species_id, ecosystem_id, interaction_id) is populated.
     */
    @Transactional
    public long createFact(FactCreateRequest req) {
        String subjectCol = switch (req.subjectType().trim().toUpperCase()) {
            case "SPECIES" -> "species_id";
            case "ECOSYSTEM" -> "ecosystem_id";
            case "INTERACTION" -> "interaction_id";
            default -> throw new IllegalArgumentException("Unsupported fact subjectType: " + req.subjectType());
        };

        long factId = jdbc.sql("""
            INSERT INTO interesting_facts (fact_text, publication_status)
            VALUES (:text, :status)
            RETURNING fact_id
            """)
                .param("text", req.factText().trim())
                .param("status", req.publicationStatus().trim().toUpperCase())
                .query(Long.class)
                .single();

        jdbc.sql("INSERT INTO fact_subjects (fact_id, " + subjectCol + ") VALUES (:factId, :subjectId)")
                .param("factId", factId)
                .param("subjectId", req.subjectId())
                .update();

        if (req.citationSourceId() != null) {
            jdbc.sql("""
                INSERT INTO entity_citations (source_id, fact_id)
                VALUES (:sourceId, :factId)
                ON CONFLICT DO NOTHING
                """)
                    .param("sourceId", req.citationSourceId())
                    .param("factId", factId)
                    .update();
        }

        return factId;
    }

    @Transactional
    public void updateFact(long factId, FactUpdateRequest req) {
        int updated = jdbc.sql("""
            UPDATE interesting_facts
            SET fact_text = :text,
                publication_status = :status
            WHERE fact_id = :id
            """)
                .param("text", req.factText().trim())
                .param("status", req.publicationStatus().trim().toUpperCase())
                .param("id", factId)
                .update();
        if (updated == 0) {
            throw new ResourceNotFoundException("Fact not found: " + factId);
        }
    }

    @Transactional
    public void deleteFact(long factId) {
        int deleted = jdbc.sql("DELETE FROM interesting_facts WHERE fact_id = :id")
                .param("id", factId)
                .update();
        if (deleted == 0) {
            throw new ResourceNotFoundException("Fact not found: " + factId);
        }
    }

    @Transactional
    public long scheduleDailyFact(DailyFactScheduleRequest req) {
        Long selectionId = jdbc.sql("""
            SELECT selection_id FROM daily_fact_selections
            WHERE publication_date = CAST(:pubDate AS DATE)
            """).param("pubDate", req.publicationDate().trim()).query(Long.class).optional().orElse(null);

        if (selectionId == null) {
            selectionId = jdbc.sql("""
                INSERT INTO daily_fact_selections (publication_date, publication_status)
                VALUES (CAST(:pubDate AS DATE), 'PUBLISHED')
                RETURNING selection_id
                """).param("pubDate", req.publicationDate().trim()).query(Long.class).single();
        }

        int order = req.displayOrder() != null && req.displayOrder() > 0 ? req.displayOrder() : 1;
        jdbc.sql("""
            INSERT INTO daily_fact_items (selection_id, fact_id, display_order)
            VALUES (:selId, :factId, :ord)
            ON CONFLICT (selection_id, fact_id) DO UPDATE SET display_order = EXCLUDED.display_order
            """)
                .param("selId", selectionId)
                .param("factId", req.factId())
                .param("ord", order)
                .update();

        return selectionId;
    }
}
