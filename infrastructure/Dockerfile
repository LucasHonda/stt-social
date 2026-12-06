FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY tests/*.test.ts ./tests/
RUN npm run build && npm prune --omit=dev
FROM stt-social-runtime:phase1-shaders
USER root
RUN apt-get update && apt-get install -y --no-install-recommends libheif-examples heif-thumbnailer libheif-plugin-libde265 libimage-exiftool-perl && rm -rf /var/lib/apt/lists/*
USER 1000:1000
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
COPY infrastructure/claude-code ./infrastructure/claude-code
ENV CACHE_ROOT=/data/apps/stt-social/cache STT_STORAGE_BASE=/data/apps/stt-social FFMPEG_THREADS=2 XDG_CACHE_HOME=/tmp/stt-cache
CMD ["node","dist/src/worker.js"]
