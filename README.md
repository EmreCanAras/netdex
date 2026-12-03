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
If PostgreSQL 16+ is already running locally on port `5432`, run the loader script (it will prompt for `sudo` once to create the `admin` role and `netdex` database if they don't exist yet, then apply `01_schema.sql` and `02_seed.sql`):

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
   PostgreSQL runs initialization scripts (`01_schema.sql` and `02_seed.sql`) only when the volume is empty. Reset the volume and reload with:
   ```bash
   docker compose down -v
   docker compose up -d
   ```

### DBeaver / IntelliJ Database Connection Info
- **Host:** `localhost` | **Port:** `5432`
- **Database:** `netdex`
- **Username:** `admin` | **Password:** `p123`
