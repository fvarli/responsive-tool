# Phase 3B capture worker. Built on the official Playwright image so Chromium
# and its system dependencies (fonts, libnss, etc.) are pre-installed.
#
# IMPORTANT: build context must be the repo ROOT so the image can pull in
# both worker/ and shared/. Build with:
#
#   docker build -f worker/Dockerfile -t responsive-tool-worker .
#
FROM mcr.microsoft.com/playwright:v1.49.0-jammy

ENV NODE_ENV=production
WORKDIR /app

# shared/ is plain TS referenced by ../shared from worker tsconfig.
COPY shared ./shared

# Install worker deps first (cache-friendly).
COPY worker/package.json worker/package-lock.json* ./worker/
WORKDIR /app/worker
RUN npm ci --omit=dev || npm install --omit=dev

# Copy worker source.
COPY worker/tsconfig.json ./
COPY worker/src ./src

# Build TypeScript -> JS. typescript is a transient build dep; pruned after.
RUN npm install --no-save typescript@^5.6.0 \
    && npx tsc \
    && npm prune --omit=dev

EXPOSE 8080
ENV PORT=8080

# Output layout (rootDir derived from common ancestor of src/ and ../shared/):
#   dist/worker/src/index.js
#   dist/shared/urlValidation.core.js
CMD ["node", "dist/worker/src/index.js"]
