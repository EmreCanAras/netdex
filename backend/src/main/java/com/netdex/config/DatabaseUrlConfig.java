package com.netdex.config;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;

import javax.sql.DataSource;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

/**
 * Production PostgreSQL DataSource configuration supporting both:
 * 1) Standard Supabase / cloud PostgreSQL URI via DATABASE_URL
 *    (e.g. postgresql://postgres.[ref]:[pass]@aws-0-eu-central-1.pooler.supabase.com:6543/postgres)
 * 2) Discrete DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD environment variables.
 *
 * Automatically enables SSL and disables server-side prepared statement caching (prepareThreshold=0)
 * when connecting to Supabase Supavisor connection poolers.
 */
@Configuration
@Profile("!standalone")
public class DatabaseUrlConfig {

    private static final Logger log = LoggerFactory.getLogger(DatabaseUrlConfig.class);

    @Value("${DATABASE_URL:}")
    private String databaseUrl;

    @Value("${DB_HOST:localhost}")
    private String dbHost;

    @Value("${DB_PORT:5432}")
    private String dbPort;

    @Value("${DB_NAME:netdex}")
    private String dbName;

    @Value("${DB_USER:admin}")
    private String dbUser;

    @Value("${DB_PASSWORD:p123}")
    private String dbPassword;

    @Value("${DB_SSLMODE:}")
    private String dbSslMode;

    @Bean
    @Primary
    public DataSource postgresDataSource() {
        HikariConfig cfg = new HikariConfig();
        cfg.setDriverClassName("org.postgresql.Driver");

        if (databaseUrl != null && !databaseUrl.isBlank()) {
            String trimmed = databaseUrl.trim();
            if (trimmed.startsWith("jdbc:postgresql://")) {
                cfg.setJdbcUrl(trimmed);
                if (!dbUser.isBlank()) cfg.setUsername(dbUser);
                if (!dbPassword.isBlank()) cfg.setPassword(dbPassword);
            } else {
                String normalized = trimmed.replaceFirst("^postgres://", "postgresql://");
                URI uri = URI.create(normalized);
                String host = uri.getHost();
                int port = uri.getPort() > 0 ? uri.getPort() : 5432;
                String path = uri.getPath() != null && uri.getPath().length() > 1
                        ? uri.getPath().substring(1)
                        : "postgres";

                String userInfo = uri.getRawUserInfo();
                if (userInfo != null) {
                    int colon = userInfo.indexOf(':');
                    if (colon >= 0) {
                        cfg.setUsername(URLDecoder.decode(userInfo.substring(0, colon), StandardCharsets.UTF_8));
                        cfg.setPassword(URLDecoder.decode(userInfo.substring(colon + 1), StandardCharsets.UTF_8));
                    } else {
                        cfg.setUsername(URLDecoder.decode(userInfo, StandardCharsets.UTF_8));
                    }
                }

                boolean isSupabaseOrCloud = host != null && !host.equals("localhost") && !host.equals("127.0.0.1");
                String query = isSupabaseOrCloud
                        ? "?sslmode=require&prepareThreshold=0"
                        : "";
                String jdbcUrl = "jdbc:postgresql://" + host + ":" + port + "/" + path + query;
                cfg.setJdbcUrl(jdbcUrl);
                log.info("Configured PostgreSQL DataSource from DATABASE_URL -> host={}, port={}, db={}", host, port, path);
            }
        } else {
            boolean isRemote = !dbHost.equals("localhost") && !dbHost.equals("127.0.0.1");
            String sslMode = (dbSslMode != null && !dbSslMode.isBlank())
                    ? dbSslMode
                    : (isRemote ? "require" : "prefer");
            String jdbcUrl = "jdbc:postgresql://" + dbHost + ":" + dbPort + "/" + dbName
                    + "?sslmode=" + sslMode + (isRemote ? "&prepareThreshold=0" : "");
            cfg.setJdbcUrl(jdbcUrl);
            cfg.setUsername(dbUser);
            cfg.setPassword(dbPassword);
            log.info("Configured PostgreSQL DataSource -> {}:{}/{}", dbHost, dbPort, dbName);
        }

        cfg.setMaximumPoolSize(6);
        cfg.setMinimumIdle(1);
        cfg.setConnectionTimeout(15000);
        return new HikariDataSource(cfg);
    }
}
