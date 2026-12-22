# Netdex - Animal Species & Ecological Database

## Overview

Netdex models **extant biodiversity**, **deep-time paleobiology**, **directed ecological interaction networks**, and **curated natural-history facts** strictly within **Kingdom Animalia** on PostgreSQL 16+ (3NF normalized).

### Data Stack & Reconciliation Architecture

| Pipeline Stage / Script | Purpose | Sources & Controls |
| :--- | :--- | :--- |
| [`scripts/etl_common.py`](scripts/etl_common.py) | Pre-ETL hygiene, taxonomic reconciliation & controlled vocabularies | Strict `Animalia` gatekeeper, `CanonicalTaxonResolver`, acyclic `RANK_DEPTH` re-parenting, **IUCN Global Ecosystem Typology (GET v2.1)** crosswalk, biome-region Cartesian guard, BibTeX/citation & multilingual vernacular sanitizers |
| [`scripts/01_validate_sample.py`](scripts/01_validate_sample.py) | 10-species live endpoint validation | Probes **COL XR**, **Wikidata SPARQL**, **IUCN Red List / GBIF**, **PBDB v1.2**, **GloBI**, and **Mangal v2** -> `raw_data/sample_10_validation.json` |
| [`scripts/02_extract_raw.py`](scripts/02_extract_raw.py) | Multi-source raw data extraction (~750 Animalia species) | Persists offline snapshots in `raw_data/*.json` (supports optional `IUCN_API_TOKEN` env var for direct IUCN v4 API calls alongside GBIF IUCN Checklist `53131`) |
| [`scripts/03_transform_load.py`](scripts/03_transform_load.py) | 100% offline 3NF transform, load & 12-point schema audit | Generates `processed_data/csv/*.csv`, `processed_data/seed.sql`, and syncs [`database/02_seed.sql`](database/02_seed.sql) |

---

## Running the ETL Pipeline

```bash
# Optional: set IUCN Red List v4 API token if available
# export IUCN_API_TOKEN="your_token_here"

python3 netdex/scripts/01_validate_sample.py
python3 netdex/scripts/02_extract_raw.py
python3 netdex/scripts/03_transform_load.py
```

---

## Database Setup

### Option A: Native PostgreSQL (Linux — Recommended if Docker is not installed)
For a fresh PostgreSQL 16+ installation on port `5432`, the loader creates the `admin` role and `netdex` database if needed and runs scripts 01 through 06. The loader rebuilds the schema and replaces existing data.

```bash
./netdex/scripts/04_load_postgres.sh
```

### Option B: Docker / OrbStack
1. Open **Docker Desktop** (or **OrbStack**) on your computer.
2. Open a terminal inside `netdex/` and run:

   #### First-time setup
   ```bash
   docker compose up -d
   ```

   #### Reloading after regenerating `database/02_seed.sql`
   Docker runs the numbered SQL scripts only when the volume is empty. For a disposable development database, the following commands remove the volume and reload the entire dataset.
   ```bash
   docker compose down -v
   docker compose up -d
   ```

### Upgrading an existing database

If scripts 01 through 05 are already installed, run only the following migration from the repository root before starting the updated backend. It preserves existing data and can be reapplied.

```bash
psql -h localhost -U admin -d netdex -v ON_ERROR_STOP=1 -1 -f database/06_wiki_routines.sql
```

The `standalone` profile installs the procedures and triggers automatically in its temporary database.

### Backend SQL logs and tests

Run `./mvnw test` from `backend/` to exercise the API against embedded PostgreSQL 16. The tests write to `target/test-logs/sql.log`. The running application writes to `logs/sql.log` relative to its working directory. Set `--netdex.sql-log-dir=/path/to/logs` to change that directory.

Each line contains a UTC timestamp and the SQL submitted by Spring JDBC. Bound parameters appear as `?`. Procedure calls appear as `CALL` statements. A log line records an execution attempt, including attempts that roll back. Archives rotate daily or at 10 MB, with a seven-day history and a 50 MB archive limit.

### DBeaver / IntelliJ Database Connection Info
- **Host:** `localhost` | **Port:** `5432`
- **Database:** `netdex`
- **Username:** `admin` | **Password:** `p123`
