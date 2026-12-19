-- =============================================================================
-- Migration 03: Species Media & Visual Plates (3NF Normalized & Idempotent)
-- Target: PostgreSQL 16+ (NatDex / Netdex)
-- Stores HTTPS image & thumbnail URLs, attribution, and licensing metadata
-- rather than binary BYTEA blobs.
-- =============================================================================

CREATE TABLE IF NOT EXISTS species_media (
    media_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    species_id      BIGINT NOT NULL,
    image_url       TEXT NOT NULL,
    thumb_url       TEXT,
    media_role      VARCHAR(30) NOT NULL DEFAULT 'PRIMARY',
    caption         TEXT,
    attribution     VARCHAR(300),
    license_code    VARCHAR(80),
    source_url      TEXT,
    source_provider VARCHAR(40),
    width_px        INTEGER,
    height_px       INTEGER,
    is_primary      BOOLEAN NOT NULL DEFAULT FALSE,
    display_order   SMALLINT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_species_media_species
        FOREIGN KEY (species_id) REFERENCES animal_species(species_id)
        ON DELETE CASCADE,
    CONSTRAINT uq_species_media_species_url
        UNIQUE (species_id, image_url),
    CONSTRAINT chk_species_media_image_url
        CHECK (image_url ~* '^https?://'),
    CONSTRAINT chk_species_media_thumb_url
        CHECK (thumb_url IS NULL OR thumb_url ~* '^https?://'),
    CONSTRAINT chk_species_media_source_url
        CHECK (source_url IS NULL OR source_url ~* '^https?://'),
    CONSTRAINT chk_species_media_role
        CHECK (media_role IN (
            'PRIMARY', 'FOSSIL', 'SILHOUETTE', 'GALLERY', 'ILLUSTRATION'
        )),
    CONSTRAINT chk_species_media_provider
        CHECK (source_provider IS NULL OR source_provider IN (
            'WIKIMEDIA', 'GBIF', 'INATURALIST', 'PHYLOPIC', 'MANUAL'
        )),
    CONSTRAINT chk_species_media_dimensions
        CHECK (
            (width_px IS NULL OR width_px > 0)
            AND (height_px IS NULL OR height_px > 0)
        )
);

-- Guarantee at most one primary image per species
CREATE UNIQUE INDEX IF NOT EXISTS uq_species_media_primary
    ON species_media (species_id)
    WHERE is_primary = TRUE;

-- Fast ordered retrieval of a species' media gallery (primary first)
CREATE INDEX IF NOT EXISTS idx_species_media_species_order
    ON species_media (species_id, is_primary DESC, display_order ASC, media_id ASC);

-- Keep updated_at refreshed automatically using the existing trigger function
DROP TRIGGER IF EXISTS trg_species_media_updated_at ON species_media;
CREATE TRIGGER trg_species_media_updated_at
    BEFORE UPDATE ON species_media
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Convenience view resolving each species' preferred display image
CREATE OR REPLACE VIEW v_species_primary_media AS
SELECT DISTINCT ON (sm.species_id)
    sm.species_id,
    sm.media_id,
    sm.image_url,
    COALESCE(sm.thumb_url, sm.image_url) AS thumb_url,
    sm.media_role,
    sm.caption,
    sm.attribution,
    sm.license_code,
    sm.source_url,
    sm.source_provider,
    sm.width_px,
    sm.height_px
FROM species_media sm
ORDER BY sm.species_id, sm.is_primary DESC, sm.display_order ASC, sm.media_id ASC;
