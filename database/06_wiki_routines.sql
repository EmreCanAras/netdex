-- PostgreSQL 16. Safe to apply to an existing wiki after migrations 01-05.
-- Each CALL participates in the caller's transaction.
CREATE OR REPLACE PROCEDURE create_wiki_fact(
    IN p_fact_text text,
    IN p_status text,
    IN p_subject_type text,
    IN p_subject_id bigint,
    IN p_source_id bigint,
    OUT p_fact_id bigint
)
LANGUAGE plpgsql AS $$
DECLARE
    subject_kind text := upper(btrim(p_subject_type) COLLATE "C");
BEGIN
    IF subject_kind IS NULL OR subject_kind NOT IN ('SPECIES', 'ECOSYSTEM', 'INTERACTION') THEN
        RAISE EXCEPTION 'Invalid fact subject type' USING ERRCODE = '23514';
    END IF;
    IF p_fact_text IS NULL OR p_fact_text !~ '[^[:space:]]' THEN
        RAISE EXCEPTION 'A fact must contain text' USING ERRCODE = '23514';
    END IF;

    INSERT INTO interesting_facts (fact_text, publication_status)
    VALUES (btrim(p_fact_text), upper(btrim(p_status) COLLATE "C"))
    RETURNING fact_id INTO p_fact_id;

    INSERT INTO fact_subjects (fact_id, species_id, ecosystem_id, interaction_id)
    VALUES (p_fact_id,
            CASE WHEN subject_kind = 'SPECIES' THEN p_subject_id END,
            CASE WHEN subject_kind = 'ECOSYSTEM' THEN p_subject_id END,
            CASE WHEN subject_kind = 'INTERACTION' THEN p_subject_id END);

    IF p_source_id IS NOT NULL THEN
        INSERT INTO entity_citations (source_id, fact_id) VALUES (p_source_id, p_fact_id);
    END IF;
END;
$$;

CREATE OR REPLACE PROCEDURE schedule_daily_fact(
    IN p_date date,
    IN p_fact_id bigint,
    IN p_display_order integer,
    OUT p_selection_id bigint
)
LANGUAGE plpgsql AS $$
BEGIN
    -- Serialize edits for one date without changing an existing selection's status.
    INSERT INTO daily_fact_selections (publication_date, publication_status)
    VALUES (p_date, 'PUBLISHED')
    ON CONFLICT (publication_date) DO UPDATE SET publication_date = EXCLUDED.publication_date
    RETURNING selection_id INTO p_selection_id;

    INSERT INTO daily_fact_items (selection_id, fact_id, display_order)
    VALUES (p_selection_id, p_fact_id, coalesce(p_display_order, 1))
    ON CONFLICT (selection_id, fact_id) DO UPDATE SET display_order = EXCLUDED.display_order;
END;
$$;

-- The self-parent CHECK cannot detect cycles spanning several taxa.
-- An AFTER trigger sees all changes in a multi-row insert or update.
CREATE OR REPLACE FUNCTION check_taxon_ancestry() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    ancestor bigint := NEW.parent_taxon_id;
    visited bigint[] := ARRAY[NEW.taxon_id];
BEGIN
    WHILE ancestor IS NOT NULL LOOP
        IF ancestor = ANY(visited) THEN
            RAISE EXCEPTION 'A taxon cannot be its own ancestor' USING ERRCODE = '23514';
        END IF;
        visited := array_append(visited, ancestor);
        -- Prevent concurrent reparenting of an ancestor while walking the chain.
        SELECT parent_taxon_id INTO ancestor
        FROM taxonomic_groups WHERE taxon_id = ancestor FOR SHARE;
    END LOOP;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_taxonomic_groups_acyclic
AFTER INSERT OR UPDATE OF parent_taxon_id ON taxonomic_groups
FOR EACH ROW WHEN (NEW.parent_taxon_id IS NOT NULL)
EXECUTE FUNCTION check_taxon_ancestry();

-- Normalize before uniqueness checks while preserving accents and name casing.
CREATE OR REPLACE FUNCTION normalize_common_name() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.common_name := btrim(regexp_replace(NEW.common_name, '[[:space:]]+', ' ', 'g'));
    NEW.language := lower(btrim(NEW.language, E' \t\n\r') COLLATE "C");
    IF NEW.common_name = '' OR NEW.language = '' THEN
        RAISE EXCEPTION 'Common name and language cannot be blank' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_species_common_names_normalize
BEFORE INSERT OR UPDATE OF common_name, language ON species_common_names
FOR EACH ROW EXECUTE FUNCTION normalize_common_name();
