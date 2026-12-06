# STT Social Media Engine Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development for independent modules; execute infrastructure and integration sequentially.

**Goal:** Run a secure, queued media engine entirely on the NAS and deliver the real 30-second Reel and five-image Photo Dump to MEGA.

**Architecture:** TypeScript modules behind NestJS API, one BullMQ worker, dedicated PostgreSQL and Redis. Existing Python Storage Toolkit remains the sole MEGA boundary. FFmpeg/Sharp run in a non-root Ubuntu 26.04 worker with i965 and measured VAAPI capability.

**Tech Stack:** Node.js 24 LTS, TypeScript, NestJS, PostgreSQL 17, Redis 7, BullMQ, Sharp, FFmpeg 8.

**Spec:** ../../PHASE-1-SPEC.md

## Global constraints

- Preserve Phase 0, its credentials, all existing services and all personal files.
- CPU 2, RAM 2 GiB, one render, two FFmpeg threads, cache 40 GiB, minimum free 50 GiB.
- No privileged mode, Docker socket, public API, Cloudflare route, AI or PC dependence.
- Use only synthetic authorized fixtures; metadata stripped on publishable outputs.
- Validate real acceleration before full implementation; 4K limitation is not an MVP blocker.

## Review focus

- Malicious paths and text cannot escape the cache or become shell/filter commands.
- Interrupted/retried jobs preserve unverified output and do not duplicate remote objects.
- Cache reservations are atomic with existing toolkit operations.
- A bad timeline/media error never triggers hardware fallback.
- Silent, rotated, HEVC and differing-FPS clips preserve duration/orientation and valid audio.

## Tasks

- [x] 1. Build constrained runtime image; test real VAAPI and CPU for all four benchmark scenarios; record resource and visual metrics.
- [x] 2. Write failing tests then implement common process/error/path contracts and independent media/image toolkit.
- [x] 3. Write failing tests then implement versioned timeline validation, planning, presets and CPU/Intel providers.
- [x] 4. Implement dedicated persistence/queue, atomic cache reservations through an additive toolkit bridge, recovery/cancellation/idempotency and backpressure.
- [x] 5. Implement authenticated loopback-only NestJS API, OpenAPI and CLI; validate HTTP contracts.
- [x] 6. Generate synthetic video/image matrix, run unit/integration/resilience checks, produce both MEGA demos and manifests, revalidate Phase 0 and existing services.
- [x] 7. Review, fix and document real benchmarks, operations, limitations and acceptance evidence. No completion claim without observed results.

Ruling: Keep files in the existing isolated `stt-social` project directory. The parent repository is dominated by pre-existing untracked production projects; do not stage or move those files to create a worktree.

Ruling: Use a dedicated small Docker subnet after route inspection because automatic pools were exhausted in Phase 0. Keep Phase 0 `compose.yaml` intact; new services use `docker-compose.yml` explicitly.
