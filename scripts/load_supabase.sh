#!/usr/bin/env bash
# =============================================================================
# Load Netdex 3NF Schema & 25k+ Seed Rows Directly into Supabase PostgreSQL
#
# Usage:
#   DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres" \
#     bash scripts/load_supabase.sh
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCHEMA_SQL="${ROOT_DIR}/database/01_schema.sql"
SEED_SQL="${ROOT_DIR}/database/02_seed.sql"
MEDIA_MIGRATION_SQL="${ROOT_DIR}/database/03_species_media_migration.sql"
MEDIA_SEED_SQL="${ROOT_DIR}/database/04_species_media_seed.sql"
SEARCH_MIGRATION_SQL="${ROOT_DIR}/database/05_multilingual_search_migration.sql"
WIKI_ROUTINES_SQL="${ROOT_DIR}/database/06_wiki_routines.sql"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: Please set DATABASE_URL to your Supabase Session Pooler (port 5432) or Direct URI." >&2
  exit 1
fi

echo "==> 1/3 Applying Netdex 3NF Schema (01_schema.sql) to Supabase..."
psql -v ON_ERROR_STOP=1 "${DATABASE_URL}" -f "${SCHEMA_SQL}"

echo "==> 2/3 Streaming Seed Dataset (02_seed.sql) to Supabase..."
grep -v "(3346, 319," "${SEED_SQL}" | psql -v ON_ERROR_STOP=1 "${DATABASE_URL}"

if [[ -f "${MEDIA_MIGRATION_SQL}" ]]; then
  echo "==> Applying species_media migration (03_species_media_migration.sql)..."
  psql -v ON_ERROR_STOP=1 "${DATABASE_URL}" -f "${MEDIA_MIGRATION_SQL}"
fi

if [[ -f "${MEDIA_SEED_SQL}" ]]; then
  echo "==> Loading species_media seed (04_species_media_seed.sql)..."
  psql -v ON_ERROR_STOP=1 "${DATABASE_URL}" -f "${MEDIA_SEED_SQL}"
fi

if [[ -f "${SEARCH_MIGRATION_SQL}" ]]; then
  echo "==> Applying multilingual search migration (05_multilingual_search_migration.sql)..."
  psql -v ON_ERROR_STOP=1 "${DATABASE_URL}" -f "${SEARCH_MIGRATION_SQL}"
fi

echo "==> Applying wiki procedures and triggers (06_wiki_routines.sql)..."
psql -1 -v ON_ERROR_STOP=1 "${DATABASE_URL}" -f "${WIKI_ROUTINES_SQL}"

echo "==> 3/3 Verifying Supabase row counts:"
psql "${DATABASE_URL}" -c "
SELECT 'animal_species' AS table_name, COUNT(*) AS rows FROM animal_species
UNION ALL SELECT 'taxonomic_groups', COUNT(*) FROM taxonomic_groups
UNION ALL SELECT 'species_common_names', COUNT(*) FROM species_common_names
UNION ALL SELECT 'ecological_interactions', COUNT(*) FROM ecological_interactions
UNION ALL SELECT 'species_occurrences', COUNT(*) FROM species_occurrences
UNION ALL SELECT 'interesting_facts', COUNT(*) FROM interesting_facts
UNION ALL SELECT 'entity_citations', COUNT(*) FROM entity_citations;
"
echo "==> Supabase database successfully initialized and seeded!"
