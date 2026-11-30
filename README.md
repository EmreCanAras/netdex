# Netdex - Animal Species & Ecological Database

## Set up (Database)

1. Open **Docker Desktop** (or **OrbStack**) on your computer.
2. Open a terminal inside the project folder and follow the option that applies to you:

   ### First-time setup (if you have never started the database before)
   ```bash
   docker compose up -d
   ```

   ### Updating an existing setup (if you previously ran the empty database)
   PostgreSQL only runs the initialization scripts (`01_schema.sql` and `02_seed.sql`) when the database volume is empty. To reset the old volume and load the new seed data, run:
   ```bash
   docker compose down -v
   docker compose up -d
   ```

3. DBeaver / IntelliJ Database connection info:
   - **Host:** `localhost` | **Port:** `5432`
   - **Database:** `netdex`
   - **Username:** `admin` | **Password:** `p123`
