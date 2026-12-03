# =============================================================================
# Unified Production Dockerfile (React Frontend + Spring Boot 3 JDBC Backend)
# Compatible with Render ($PORT), Hugging Face Spaces (7860), Koyeb & Fly.io
# =============================================================================

# Stage 1: Build React/TypeScript Encyclopedia UI
FROM node:22-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Stage 2: Package Spring Boot 3 + Spring JDBC Fat JAR with static UI assets
FROM eclipse-temurin:17-jdk-jammy AS backend-build
WORKDIR /app/backend
COPY backend/.mvn/ .mvn/
COPY backend/mvnw backend/pom.xml ./
RUN chmod +x ./mvnw
COPY backend/src/ src/
COPY --from=frontend-build /app/frontend/dist/ src/main/resources/static/
RUN ./mvnw -B package -DskipTests

# Stage 3: Minimal Production Runtime
FROM eclipse-temurin:17-jre-jammy
WORKDIR /app
COPY --from=backend-build /app/backend/target/netdex-wiki-backend-1.0.0.jar /app/app.jar
COPY database/ /app/database/

ENV PORT=7860
EXPOSE 7860

ENTRYPOINT ["java", "-Xmx384m", "-jar", "/app/app.jar"]
