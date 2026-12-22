#!/usr/bin/env bash
# =============================================================================
# Load Netdex Schema & Seed into Local Native PostgreSQL (No Docker Required)
# Matches connection settings in README.md / docker-compose.yml:
#   Host: localhost | Port: 5432 | DB: netdex | User: admin | Password: p123
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NETDEX_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
SCHEMA_SQL="${NETDEX_DIR}/database/01_schema.sql"
SEED_SQL="${NETDEX_DIR}/database/02_seed.sql"
MEDIA_MIGRATION_SQL="${NETDEX_DIR}/database/03_species_media_migration.sql"
MEDIA_SEED_SQL="${NETDEX_DIR}/database/04_species_media_seed.sql"
SEARCH_MIGRATION_SQL="${NETDEX_DIR}/database/05_multilingual_search_migration.sql"
WIKI_ROUTINES_SQL="${NETDEX_DIR}/database/06_wiki_routines.sql"

DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-netdex}"
DB_USER="${DB_USER:-admin}"
DB_PASSWORD="${DB_PASSWORD:-p123}"

# 1. Check if admin/netdex is already accessible; if not, bootstrap via local postgres superuser
if ! PGPASSWORD="${DB_PASSWORD}" psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -c "SELECT 1;" >/dev/null 2>&1; then
    echo "==> Creating PostgreSQL role '${DB_USER}' and database '${DB_NAME}' (requires sudo once)..."
    sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${DB_USER}') THEN
        CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASSWORD}';
    ELSE
        ALTER ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASSWORD}';
    END IF;
END
\$\$;
SQL

    if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
        sudo -u postgres createdb -O "${DB_USER}" -E UTF8 -l C -T template0 "${DB_NAME}"
    else
        DB_CTYPE="$(sudo -u postgres psql -tAc "SELECT datctype FROM pg_database WHERE datname='${DB_NAME}'" | tr -d '[:space:]')"
        if [[ "${DB_CTYPE}" != "C" && "${DB_CTYPE}" != "C.UTF-8" ]]; then
            echo "==> Recreating '${DB_NAME}' with C locale (UTF-8) for case-insensitive index compatibility..."
            sudo -u postgres dropdb --if-exists "${DB_NAME}"
            sudo -u postgres createdb -O "${DB_USER}" -E UTF8 -l C -T template0 "${DB_NAME}"
        else
            sudo -u postgres psql -c "ALTER DATABASE ${DB_NAME} OWNER TO ${DB_USER};"
        fi
    fi
fi

# 2. Apply schema (01_schema.sql) and seed data (02_seed.sql)
echo "==> Applying schema: ${SCHEMA_SQL}"
PGPASSWORD="${DB_PASSWORD}" psql -v ON_ERROR_STOP=1 -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -f "${SCHEMA_SQL}"

echo "==> Loading seed data: ${SEED_SQL}"
PGPASSWORD="${DB_PASSWORD}" psql -v ON_ERROR_STOP=1 -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -f "${SEED_SQL}"

if [[ -f "${MEDIA_MIGRATION_SQL}" ]]; then
    echo "==> Applying species_media migration: ${MEDIA_MIGRATION_SQL}"
    PGPASSWORD="${DB_PASSWORD}" psql -v ON_ERROR_STOP=1 -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -f "${MEDIA_MIGRATION_SQL}"
fi

if [[ -f "${MEDIA_SEED_SQL}" ]]; then
    echo "==> Loading species_media seed: ${MEDIA_SEED_SQL}"
    PGPASSWORD="${DB_PASSWORD}" psql -v ON_ERROR_STOP=1 -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -f "${MEDIA_SEED_SQL}"
fi

if [[ -f "${SEARCH_MIGRATION_SQL}" ]]; then
    echo "==> Applying multilingual search migration: ${SEARCH_MIGRATION_SQL}"
    PGPASSWORD="${DB_PASSWORD}" psql -v ON_ERROR_STOP=1 -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -f "${SEARCH_MIGRATION_SQL}"
fi

echo "==> Applying wiki procedures and triggers: ${WIKI_ROUTINES_SQL}"
PGPASSWORD="${DB_PASSWORD}" psql -1 -v ON_ERROR_STOP=1 -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -f "${WIKI_ROUTINES_SQL}"

echo "==> Verifying loaded row counts:"
PGPASSWORD="${DB_PASSWORD}" psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -c "
SELECT 'taxonomic_groups' AS table_name, COUNT(*) AS rows FROM taxonomic_groups
UNION ALL SELECT 'animal_species', COUNT(*) FROM animal_species
UNION ALL SELECT 'species_common_names', COUNT(*) FROM species_common_names
UNION ALL SELECT 'ecological_interactions', COUNT(*) FROM ecological_interactions
UNION ALL SELECT 'species_occurrences', COUNT(*) FROM species_occurrences
UNION ALL SELECT 'reference_sources', COUNT(*) FROM reference_sources
UNION ALL SELECT 'entity_citations', COUNT(*) FROM entity_citations
UNION ALL SELECT 'interesting_facts', COUNT(*) FROM interesting_facts;
"

echo "==> Done! Connect via Host=${DB_HOST} Port=${DB_PORT} DB=${DB_NAME} User=${DB_USER}"
