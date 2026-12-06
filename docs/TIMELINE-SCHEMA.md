# Timeline 1.0

`validateTimeline(unknown)` accepts only version `1.0` and rejects unknown fields. `executionPlan` is a dry run: it lists required MEGA sources, effective duration, operations and conservative working/output byte estimates. The orchestrator reserves cache, inspects downloaded sources and persists the original timeline. `renderTimeline` checks trims against inspected duration before rendering.

Required fields: `schemaVersion`, safe `projectId`, `output.width`, `output.height`, and a nonempty `timeline`. Each clip contains unique `id`, `source: {provider: "mega", path: "library/example.mp4"}`, and `start`/`end` in source seconds. Speed defaults to 1 (range 0.25–4). Incoming transitions are `cut` with duration 0 or `crossfade` with duration >0 and at most 2 seconds. The first clip must cut. Adjacent fades may not overlap each other or consume a whole clip.

Final duration is the sum of trimmed durations divided by speed, minus incoming fade durations; range 0.1–600 seconds. Up to 50 clips, 20 text overlays, 24/25/30/60 FPS, even dimensions 128–2160 × 128–3840 and bitrates `1M`–`30M` are accepted. Output codec/container are H.264/MP4, with AAC audio and fast start.

Fit is `cover` (default), `crop` (center cover), `contain` (black padding), or `background_blur` (preserved foreground with blurred cover background). None stretches the source aspect ratio. FFmpeg applies source rotation metadata automatically.

`colorGrading` accepts `none`, `natural` or `warm_cinematic` with intensity 0–1. Audio accepts `ambientVolume`, `musicVolume` (0–2), `normalize` and optional `music` using the same source object. The caller must supply licensed music. Silent clips receive generated silence; speed modifies audio tempo with the video.

Text overlays use `type: "text"`, `text` (1–1000 characters), `start`, `end`, position (`top-center`, `center`, `bottom-center`) and optional `fontSize` (12–120). Overlay windows must fit the final duration. Text is written to generated files with FFmpeg expansion disabled, never embedded as filter expressions.

`render.provider` is `auto`, `intel_vaapi` or `cpu`; `fallback` defaults true. CPU `cpuPreset` and `crf` (16–30) are bounded. Presets exported from `src/presets.ts` are declarative suggestions, and never choose source media or bundle music.

Sources must be safe relative MEGA paths. Local resolved inputs/output are confined to `CACHE_ROOT` and symlinks are rejected by the shared path validator. The engine never accepts arbitrary FFmpeg options in the timeline.
