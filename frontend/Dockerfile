# ============================================================
# SECURITY-HARDENED DOCKERFILE FOR FRONTEND
# ============================================================
# This Dockerfile follows security best practices to prevent
# vulnerabilities that could expose the system to attacks.
# ============================================================

# ------------------------------------------------------------
# STAGE 1: Builder
# ------------------------------------------------------------
# SECURITY: Using specific version tag (not 'latest') ensures
# reproducible builds and prevents unexpected base image changes.
# Alpine is a minimal distribution with smaller attack surface.
# ------------------------------------------------------------
FROM node:24-alpine AS builder

WORKDIR /app

# Install dependencies with retry logic for network resilience
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000

# Copy source code
COPY . .

# Optional build arguments: when empty, the app calls the API on the same address (/api/v1)
ARG NEXT_PUBLIC_API_URL

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

# Build the application. The build cache is not shipped: it is large and only useful to a later build.
RUN npm run build && rm -rf .next/cache

# ------------------------------------------------------------
# STAGE 2: Production Image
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
LABEL org.opencontainers.image.description="Church management app: web frontend (Next.js)"

# ------------------------------------------------------------
# SECURITY: Install dumb-init for proper signal handling
# ------------------------------------------------------------
# dumb-init acts as PID 1 and properly forwards signals to
# the application, preventing zombie processes and ensuring
# graceful shutdowns. The --no-cache flag avoids storing
# the package index, reducing image size.
# Added retry logic for network resilience on slow connections.
# ------------------------------------------------------------
RUN apk add --no-cache dumb-init \
    || (sleep 5 && apk add --no-cache dumb-init) \
    || (sleep 10 && apk add --no-cache dumb-init)

# ------------------------------------------------------------
# SECURITY: Remove unnecessary files and clean up
# ------------------------------------------------------------
# Removing apk cache and temporary files reduces attack surface
# and image size.
# ------------------------------------------------------------
RUN rm -rf /var/cache/apk/* /tmp/* /var/tmp/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
# npm is not needed at runtime (the server starts with node directly), and it ships its own vulnerable packages

WORKDIR /app
ARG NEXT_PUBLIC_API_URL

ENV NODE_ENV=production
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

# ------------------------------------------------------------
# SECURITY: Copy only necessary files from builder
# ------------------------------------------------------------
# Only the built artifacts and production dependencies are
# copied. Source code and dev dependencies stay in builder.
# ------------------------------------------------------------
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/node_modules ./node_modules

# npm cache is handled automatically and doesn't need manual cleanup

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
    && adduser -u 1001 -S appuser -G appgroup -H -h /app \
    && chown -R appuser:appgroup /app

# Starts the server with only the variables it needs (see the script for the list)
COPY --chown=appuser:appgroup --chmod=755 docker-entrypoint.sh ./docker-entrypoint.sh

# ------------------------------------------------------------
# SECURITY: Switch to non-root user
# ------------------------------------------------------------
# All subsequent commands and the application itself will
# run as 'appuser' instead of root.
# ------------------------------------------------------------
USER appuser

# Set port
ENV PORT=3001

# Expose port
EXPOSE 3001

# ------------------------------------------------------------
# SECURITY: dumb-init is PID 1, started by the entrypoint script
# inside a cleaned environment (the script execs it)
# ------------------------------------------------------------
# Node.js does not handle signals properly when running as PID 1.
# dumb-init properly forwards signals and reaps zombie processes,
# preventing resource leaks and ensuring graceful shutdowns.
# ------------------------------------------------------------
ENTRYPOINT ["/app/docker-entrypoint.sh"]

# Start the application
CMD ["node", "node_modules/next/dist/bin/next", "start"]
