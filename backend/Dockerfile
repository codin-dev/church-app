# ============================================================
# SECURITY-HARDENED DOCKERFILE FOR BACKEND
# ============================================================
# This Dockerfile follows security best practices to prevent
# vulnerabilities that could expose the system to attacks.
# ============================================================

# Build a platform-independent index on the build host. Only public map data
# is downloaded here. The deployed backend needs no geocoding service.
FROM --platform=$BUILDPLATFORM python:3.13-slim AS geodata
WORKDIR /geo
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 \
    && pip install --no-cache-dir --only-binary=:all: --no-deps osmium==4.1.1 \
    && python -c "import osmium"
ADD https://download.geofabrik.de/europe/romania-latest.osm.pbf /geo/romania.osm.pbf
COPY scripts/build-geocoding-index.py .
RUN python build-geocoding-index.py romania.osm.pbf romania.sqlite
COPY scripts/geocoding-notice.txt NOTICE

# ------------------------------------------------------------
# STAGE 1: Builder
# ------------------------------------------------------------
# SECURITY: Using specific version tag (not 'latest') ensures
# reproducible builds and prevents unexpected base image changes.
# Alpine is a minimal distribution with smaller attack surface.
# ------------------------------------------------------------
FROM node:24-alpine AS builder

WORKDIR /app

# Install all dependencies with retry logic for network resilience
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000

# Copy source code
COPY . .

# Build TypeScript
RUN npm run build

# The release scripts copy CHANGELOG.md into the build context; when it is missing (a build from backend/ alone)
# the folder stays empty and the app simply has no changelog to show
RUN mkdir -p changelog && if [ -f CHANGELOG.md ]; then cp CHANGELOG.md changelog/; fi

# ------------------------------------------------------------
# STAGE 2: matching PostgreSQL client tools
# ------------------------------------------------------------
# pg_dump and pg_restore must match the database's major version, the one named in docker-compose.prod.yml (17).
# Alpine releases that ship postgresql17-client are older than the current node:24-alpine, so the two
# binaries and the libraries they link to (except musl itself) are taken from the database image.
# ------------------------------------------------------------
FROM postgres:17-alpine AS pgtools
RUN mkdir -p /out/bin /out/lib \
    && for tool in pg_dump pg_restore; do \
         cp "/usr/local/bin/$tool" /out/bin/ \
         && ldd "/usr/local/bin/$tool" | awk '/=>/ { print $3 }' | grep -v 'musl' | while read -r lib; do cp -L "$lib" /out/lib/; done; \
       done \
    && ls /out/bin

# ------------------------------------------------------------
# STAGE 3: Production Image
# ------------------------------------------------------------
# SECURITY: Multi-stage build ensures build tools and dev
# dependencies are not included in the final image.
# ------------------------------------------------------------
FROM node:24-alpine

# The Node image can lag behind Alpine security fixes for the BusyBox packages.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client \
    || (sleep 5 && apk upgrade --no-cache busybox busybox-binsh ssl_client) \
    || (sleep 10 && apk upgrade --no-cache busybox busybox-binsh ssl_client)

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
# Address of the update feed the app polls for new versions (empty: no notices)
ARG UPDATE_FEED_URL=
ENV UPDATE_FEED_URL=$UPDATE_FEED_URL
LABEL org.opencontainers.image.description="Church management app: backend API (Express, PostgreSQL)"

# ------------------------------------------------------------
# SECURITY: Install only necessary system packages
# ------------------------------------------------------------
# - chromium: Required for Puppeteer PDF generation
# - nss, freetype, harfbuzz: Chromium dependencies
# - ca-certificates: For HTTPS connections
# - ttf-freefont: Font rendering for PDFs
# - dumb-init: Proper signal handling (prevents zombie processes)
#
# The --no-cache flag prevents caching the package index,
# reducing image size and avoiding stale package vulnerabilities.
# Added retry logic for network resilience on slow connections.
# ------------------------------------------------------------
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont \
    dumb-init \
    su-exec \
    || (sleep 5 && apk add --no-cache chromium nss freetype harfbuzz ca-certificates ttf-freefont dumb-init su-exec) \
    || (sleep 10 && apk add --no-cache chromium nss freetype harfbuzz ca-certificates ttf-freefont dumb-init su-exec)

# ------------------------------------------------------------
# SECURITY: Remove unnecessary files and clean up
# ------------------------------------------------------------
# Removing apk cache and temporary files reduces attack surface
# and image size.
# ------------------------------------------------------------
RUN rm -rf /var/cache/apk/* /tmp/* /var/tmp/*

# Tell Puppeteer to use installed Chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

WORKDIR /app

# Install only production dependencies
COPY package*.json ./

# ------------------------------------------------------------
# SECURITY: Install production dependencies with retry logic
# ------------------------------------------------------------
# This removes downloaded tarballs and metadata that could
# contain sensitive information or be exploited.
# Added retry logic for network resilience on slow connections.
# ------------------------------------------------------------
RUN --mount=type=cache,target=/root/.npm \
    npm ci --only=production --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
# npm (and its bundled packages) is not needed at runtime: the app, the migrations and the deploy scripts run
# `node` directly, and leaving npm in the image ships its dependencies' vulnerabilities

# Public ODbL database, separate from the application and its private records.
COPY --from=geodata /geo/romania.sqlite /geo/NOTICE /app/geodata/

# Copy built files from builder
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src/templates ./src/templates
COPY --from=builder /app/migrations ./migrations
COPY --from=builder /app/changelog ./changelog
# pg_dump/pg_restore 17 with their own libraries. LD_LIBRARY_PATH is set only by backup-install.sh, for pg_dump alone,
# never globally: Node and Chromium must keep loading the system libraries
COPY --from=pgtools /out /opt/pgtools
# The build fails here if a library the tools need is missing
RUN LD_LIBRARY_PATH=/opt/pgtools/lib /opt/pgtools/bin/pg_dump --version \
    && LD_LIBRARY_PATH=/opt/pgtools/lib /opt/pgtools/bin/pg_restore --version
# Where the setup wizard's test backup writes; a subfolder, so the host's backups folder keeps its owner
ENV BACKUP_DIR=/app/backups/install
# Not /app/scripts: the compose file mounts the host's scripts folder over it
COPY --from=builder --chmod=755 /app/scripts/backup-install.sh ./dist/scripts/backup-install.sh

# Copy entrypoint script
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

# ------------------------------------------------------------
# SECURITY: Create non-root user and set ownership
# ------------------------------------------------------------
# Running as root is a critical security vulnerability.
# If an attacker compromises the application, they get root
# access to the container and potentially the host system.
#
# Creating a dedicated user 'appuser' with:
# - No password (-D)
# - No home directory (-H, uses /app instead)
# - Specific user/group IDs for consistency across containers
# ------------------------------------------------------------
RUN addgroup -g 1001 -S appgroup \
    && adduser -u 1001 -S appuser -G appgroup -H -h /app

# Create uploads directory with proper ownership
# Include all subdirectories that the app uses
RUN mkdir -p uploads/certificates uploads/registrations uploads/documents uploads/exports uploads/imports uploads/branding \
    && chown -R appuser:appgroup /app

# ------------------------------------------------------------
# SECURITY: Switch to non-root user
# ------------------------------------------------------------
# The entrypoint script runs as root to create/fix bind-mounted
# upload directory permissions, then uses su-exec to drop
# privileges to 'appuser' before starting the application.
# This is the standard Alpine pattern for handling bind mounts
# that are created as root by Docker on the host.
# ------------------------------------------------------------

# Expose port
EXPOSE 3000

# ------------------------------------------------------------
# SECURITY: Use dumb-init as PID 1
# ------------------------------------------------------------
# Node.js does not handle signals properly when running as PID 1.
# dumb-init properly forwards signals and reaps zombie processes,
# preventing resource leaks and ensuring graceful shutdowns.
# ------------------------------------------------------------
ENTRYPOINT ["/usr/bin/dumb-init", "--"]

# Use entrypoint script (runs migrations then starts app)
CMD ["./docker-entrypoint.sh"]
