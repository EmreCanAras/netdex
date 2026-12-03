package com.netdex.repository;

import com.netdex.dto.ContributionDtos.TaxonCreateRequest;
import com.netdex.dto.WikiDtos.*;
import com.netdex.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

@Repository
public class TaxonomyJdbcRepository {

    private final JdbcClient jdbc;
    private final SpeciesJdbcRepository speciesRepo;

    public TaxonomyJdbcRepository(JdbcClient jdbc, SpeciesJdbcRepository speciesRepo) {
        this.jdbc = jdbc;
        this.speciesRepo = speciesRepo;
    }

    public List<TaxonTreeNode> getRootNodes() {
        return queryNodesByCondition("t.parent_taxon_id IS NULL", null);
    }

    public List<TaxonTreeNode> getChildNodes(long parentTaxonId) {
        return queryNodesByCondition("t.parent_taxon_id = :parentId", parentTaxonId);
    }

    /**
     * Returns all nodes needed to render an expanded tree down to a given taxonId (roots + siblings at each ancestor level + direct children).
     */
    public List<TaxonTreeNode> getExpandedNeighborhood(long focusTaxonId) {
        String sql = """
            WITH RECURSIVE anc AS (
                SELECT taxon_id, parent_taxon_id FROM taxonomic_groups WHERE taxon_id = :focusId
                UNION ALL
                SELECT tg.taxon_id, tg.parent_taxon_id
                FROM taxonomic_groups tg JOIN anc ON tg.taxon_id = anc.parent_taxon_id
            ),
            visible_taxa AS (
                SELECT t.taxon_id
                FROM taxonomic_groups t
                WHERE t.parent_taxon_id IS NULL
                   OR t.parent_taxon_id IN (SELECT taxon_id FROM anc)
                   OR t.taxon_id IN (SELECT taxon_id FROM anc)
            ),
            desc_map AS (
                SELECT vt.taxon_id AS root_id, vt.taxon_id AS member_id
                FROM visible_taxa vt
                UNION ALL
                SELECT dm.root_id, tg.taxon_id
                FROM desc_map dm
                JOIN taxonomic_groups tg ON tg.parent_taxon_id = dm.member_id
            ),
            agg AS (
                SELECT
                    dm.root_id AS taxon_id,
                    COUNT(s.species_id) AS subtree_species,
                    COUNT(CASE WHEN s.life_status = 'EXTINCT' THEN 1 END) AS subtree_extinct
                FROM desc_map dm
                LEFT JOIN animal_species s ON s.genus_id = dm.member_id
                GROUP BY dm.root_id
            )
            SELECT
                t.taxon_id,
                t.parent_taxon_id,
                t.taxon_name,
                t.taxonomic_rank,
                (SELECT COUNT(*) FROM taxonomic_groups c WHERE c.parent_taxon_id = t.taxon_id) AS child_cnt,
                (SELECT COUNT(*) FROM animal_species ds WHERE ds.genus_id = t.taxon_id) AS direct_sp_cnt,
                COALESCE(a.subtree_species, 0) AS subtree_sp_cnt,
                COALESCE(a.subtree_extinct, 0) AS subtree_ext_cnt
            FROM taxonomic_groups t
            JOIN visible_taxa vt ON vt.taxon_id = t.taxon_id
            LEFT JOIN agg a ON a.taxon_id = t.taxon_id
            ORDER BY a.subtree_species DESC NULLS LAST, t.taxon_name ASC
            """;
        return jdbc.sql(sql)
                .param("focusId", focusTaxonId)
                .query(this::mapTreeNode)
                .list();
    }

    public TaxonArticleDto getTaxonArticle(long taxonId) {
        record BaseTaxon(long id, Long parentId, String name, String rank) {}
        BaseTaxon base = jdbc.sql("""
            SELECT taxon_id, parent_taxon_id, taxon_name, taxonomic_rank
            FROM taxonomic_groups
            WHERE taxon_id = :id
            """)
                .param("id", taxonId)
                .query((rs, rn) -> new BaseTaxon(
                        rs.getLong("taxon_id"),
                        rs.getObject("parent_taxon_id", Long.class),
                        rs.getString("taxon_name"),
                        rs.getString("taxonomic_rank")
                )).optional()
                .orElseThrow(() -> new ResourceNotFoundException("Taxon not found: " + taxonId));

        List<TaxonCrumb> lineage = jdbc.sql("""
            WITH RECURSIVE anc AS (
                SELECT taxon_id, parent_taxon_id, taxon_name, taxonomic_rank, 1 AS step
                FROM taxonomic_groups WHERE taxon_id = :id
                UNION ALL
                SELECT tg.taxon_id, tg.parent_taxon_id, tg.taxon_name, tg.taxonomic_rank, anc.step + 1
                FROM taxonomic_groups tg JOIN anc ON tg.taxon_id = anc.parent_taxon_id
            )
            SELECT taxon_id, parent_taxon_id, taxon_name, taxonomic_rank
            FROM anc
            ORDER BY step DESC
            """)
                .param("id", taxonId)
                .query((rs, rn) -> new TaxonCrumb(
                        rs.getLong("taxon_id"),
                        rs.getObject("parent_taxon_id", Long.class),
                        rs.getString("taxon_name"),
                        rs.getString("taxonomic_rank"),
                        rn
                )).list();

        List<TaxonTreeNode> childTaxa = getChildNodes(taxonId);
        List<SpeciesSummary> memberSpecies = speciesRepo.listSpecies(
                null, null, taxonId, null, null, null, null, "interactions", 80, 0
        );

        long totalSubtreeSpecies = jdbc.sql("""
            WITH RECURSIVE sub AS (
                SELECT taxon_id FROM taxonomic_groups WHERE taxon_id = :id
                UNION ALL
                SELECT tg.taxon_id FROM taxonomic_groups tg JOIN sub ON tg.parent_taxon_id = sub.taxon_id
            )
            SELECT COUNT(*) FROM animal_species WHERE genus_id IN (SELECT taxon_id FROM sub)
            """).param("id", taxonId).query(Long.class).single();

        List<CitationRef> refs = new ArrayList<>();
        List<CitationRef> rawRefs = jdbc.sql("""
            SELECT ec.citation_id, rs.source_id, rs.title, rs.citation_details
            FROM entity_citations ec
            JOIN reference_sources rs ON rs.source_id = ec.source_id
            WHERE ec.taxon_id = :id
            ORDER BY ec.citation_id ASC
            """)
                .param("id", taxonId)
                .query((rs, rn) -> new CitationRef(
                        rs.getLong("citation_id"),
                        rs.getLong("source_id"),
                        rn + 1,
                        rs.getString("title"),
                        rs.getString("citation_details"),
                        "TAXON",
                        taxonId
                )).list();
        refs.addAll(rawRefs);

        return new TaxonArticleDto(
                base.id(),
                base.parentId(),
                base.name(),
                base.rank(),
                lineage,
                childTaxa,
                memberSpecies,
                totalSubtreeSpecies,
                refs
        );
    }

    @Transactional
    public TaxonCrumb createTaxon(TaxonCreateRequest req) {
        long id = jdbc.sql("""
            INSERT INTO taxonomic_groups (parent_taxon_id, taxon_name, taxonomic_rank)
            VALUES (:parentId, :name, :rank)
            RETURNING taxon_id
            """)
                .param("parentId", req.parentTaxonId())
                .param("name", req.taxonName().trim())
                .param("rank", req.taxonomicRank().trim())
                .query(Long.class)
                .single();
        return new TaxonCrumb(id, req.parentTaxonId(), req.taxonName().trim(), req.taxonomicRank().trim(), 0);
    }

    private List<TaxonTreeNode> queryNodesByCondition(String whereCondition, Long parentId) {
        String sql = """
            WITH RECURSIVE target_nodes AS (
                SELECT t.taxon_id
                FROM taxonomic_groups t
                WHERE %s
            ),
            desc_map AS (
                SELECT tn.taxon_id AS root_id, tn.taxon_id AS member_id
                FROM target_nodes tn
                UNION ALL
                SELECT dm.root_id, tg.taxon_id
                FROM desc_map dm
                JOIN taxonomic_groups tg ON tg.parent_taxon_id = dm.member_id
            ),
            agg AS (
                SELECT
                    dm.root_id AS taxon_id,
                    COUNT(s.species_id) AS subtree_species,
                    COUNT(CASE WHEN s.life_status = 'EXTINCT' THEN 1 END) AS subtree_extinct
                FROM desc_map dm
                LEFT JOIN animal_species s ON s.genus_id = dm.member_id
                GROUP BY dm.root_id
            )
            SELECT
                t.taxon_id,
                t.parent_taxon_id,
                t.taxon_name,
                t.taxonomic_rank,
                (SELECT COUNT(*) FROM taxonomic_groups c WHERE c.parent_taxon_id = t.taxon_id) AS child_cnt,
                (SELECT COUNT(*) FROM animal_species ds WHERE ds.genus_id = t.taxon_id) AS direct_sp_cnt,
                COALESCE(a.subtree_species, 0) AS subtree_sp_cnt,
                COALESCE(a.subtree_extinct, 0) AS subtree_ext_cnt
            FROM taxonomic_groups t
            JOIN target_nodes tn ON tn.taxon_id = t.taxon_id
            LEFT JOIN agg a ON a.taxon_id = t.taxon_id
            ORDER BY a.subtree_species DESC NULLS LAST, t.taxon_name ASC
            """.formatted(whereCondition);

        var spec = jdbc.sql(sql);
        if (parentId != null) {
            spec = spec.param("parentId", parentId);
        }
        return spec.query(this::mapTreeNode).list();
    }

    private TaxonTreeNode mapTreeNode(java.sql.ResultSet rs, int rn) throws java.sql.SQLException {
        return new TaxonTreeNode(
                rs.getLong("taxon_id"),
                rs.getObject("parent_taxon_id", Long.class),
                rs.getString("taxon_name"),
                rs.getString("taxonomic_rank"),
                rs.getLong("child_cnt"),
                rs.getLong("direct_sp_cnt"),
                rs.getLong("subtree_sp_cnt"),
                rs.getLong("subtree_ext_cnt")
        );
    }
}
