package com.netdex.config;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Optional 'standalone' profile that boots a user-space PostgreSQL 16 instance
 * and initializes it directly from netdex/database/01_schema.sql and 02_seed.sql.
 * Default profile connects directly to localhost:5432/netdex (admin / p123).
 */
@Configuration
@Profile("standalone")
public class StandalonePostgresConfig {

    private static final Logger log = LoggerFactory.getLogger(StandalonePostgresConfig.class);

    private EmbeddedPostgres embeddedPostgres;

    @Value("${netdex.schema-sql-path:../database/01_schema.sql}")
    private String schemaSqlPath;

    @Value("${netdex.seed-sql-path:../database/02_seed.sql}")
    private String seedSqlPath;

    @Bean
    @Primary
    public DataSource standaloneDataSource() throws IOException {
        log.info("Starting Embedded PostgreSQL 16 (standalone profile)...");
        this.embeddedPostgres = EmbeddedPostgres.builder()
                .setPort(0)
                .setLocaleConfig("locale", "C")
                .setLocaleConfig("encoding", "UTF8")
                .start();

        DataSource ds = embeddedPostgres.getPostgresDatabase();

        Path schemaPath = resolvePath(schemaSqlPath, "database/01_schema.sql");
        Path seedPath = resolvePath(seedSqlPath, "database/02_seed.sql");
        Path dbDir = schemaPath.getParent();
        Path mediaMigrationPath = dbDir.resolve("03_species_media_migration.sql");
        Path mediaSeedPath = dbDir.resolve("04_species_media_seed.sql");
        Path searchMigrationPath = dbDir.resolve("05_multilingual_search_migration.sql");
        Path routinesPath = dbDir.resolve("06_wiki_routines.sql");

        log.info("Initializing schema from {} and seed from {}...", schemaPath, seedPath);
        try (var conn = ds.getConnection(); var stmt = conn.createStatement()) {
            String schemaSql = Files.readString(schemaPath, StandardCharsets.UTF_8);
            stmt.execute(schemaSql);
            String seedSql = Files.readString(seedPath, StandardCharsets.UTF_8);
            stmt.execute(seedSql);
            if (Files.exists(mediaMigrationPath)) {
                log.info("Applying species_media migration from {}...", mediaMigrationPath);
                stmt.execute(Files.readString(mediaMigrationPath, StandardCharsets.UTF_8));
            }
            if (Files.exists(mediaSeedPath)) {
                log.info("Loading species_media seed from {}...", mediaSeedPath);
                stmt.execute(Files.readString(mediaSeedPath, StandardCharsets.UTF_8));
            }
            if (Files.exists(searchMigrationPath)) {
                log.info("Applying multilingual search migration from {}...", searchMigrationPath);
                stmt.execute(Files.readString(searchMigrationPath, StandardCharsets.UTF_8));
            }
            log.info("Installing wiki procedures and triggers from {}...", routinesPath);
            stmt.execute(Files.readString(routinesPath, StandardCharsets.UTF_8));
        } catch (Exception e) {
            throw new IllegalStateException("Failed to initialize standalone PostgreSQL from SQL scripts", e);
        }
        log.info("Standalone PostgreSQL 16 ready on port {}", embeddedPostgres.getPort());
        return ds;
    }

    private Path resolvePath(String configured, String fallbackRelativeToRoot) {
        Path p = Path.of(configured).toAbsolutePath().normalize();
        if (Files.exists(p)) {
            return p;
        }
        Path alt = Path.of(fallbackRelativeToRoot).toAbsolutePath().normalize();
        if (Files.exists(alt)) {
            return alt;
        }
        throw new IllegalStateException("Cannot find SQL file at " + p + " or " + alt);
    }

    @PreDestroy
    public void stop() throws IOException {
        if (embeddedPostgres != null) {
            embeddedPostgres.close();
        }
    }
}
