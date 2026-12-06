# Media Toolkit

`invokeMediaTool(name, inputs, options, context)` accepts downloaded local paths only. Every path and job directory is validated under `CACHE_ROOT`; outputs use random names inside `context.workDir`. No upload, shell, AI, or publication occurs. Source files remain unchanged. All transforms remove embedded metadata. Sharp JPEG output uses sRGB and auto-orientation.

## Inspection and analysis

- `inspect_media`, `inspect_image`: one input; no options. FFprobe streams, format tags, rotation, codecs, audio, duration and compatibility are returned. Video integrity requires a complete decode. Conventional H.264/HEVC MP4 can be processed; this does not implement proprietary Insta360 stabilization, FreeFrame reframing, or raw export. Export such recordings through the manufacturer application first. Unknown codecs are not claimed compatible.
- `extract_frames`: `timestamps` (seconds) OR `interval` (seconds), `maxFrames` (1–100, default 12), `width` (16–1920, default 480), `contactSheet` (default false). Sampling without timestamps/interval uses evenly spaced midpoints. Explicit timestamps must precede EOF. Returns `{frames:[{timestamp,file}],contactSheet?}`. Contact sheets letterbox images.
- `detect_scenes`: `threshold` (0.01–0.99, default .3), `maxScenes` (1–100), `representativeFrames` (default true). FFmpeg scene-score crossings become boundaries; confidence is null because a threshold score is not a calibrated confidence. Too many scenes are rejected, never silently truncated.
- `analyze_media_quality`: complete decode check, exact SHA-256, black segments, luma values, dark/bright frame counts, FFmpeg blur score, silence events, audio peak and possible clipping, short scenes (<.5s). These are technical signals, not subjective quality rankings. SHA-256 can be compared across records for exact duplicates; perceptual duplicates are not detected. Logs are bounded by the shared process runner, so long files may retain only the most recent detailed signals. HDR/range and content affect thresholds.

## Video operations

All outputs: MP4, H.264 CPU/libx264, yuv420p, AAC, fast-start, stripped metadata. These independent tools do not select hardware providers; timeline rendering owns provider selection. Invalid/unknown options fail validation.

| Name | Options |
| --- | --- |
| `trim_video` | `start`, `end` seconds, end > start |
| `merge_clips` | none; 1–20 ordered videos |
| `crop_video` | `width`, `height`, optional `x=0`,`y=0` |
| `resize_video` | even `width`,`height`, `fit=contain` or `cover` (aspect preserved) |
| `rotate_video` | `angle`: 90, 180 or 270 |
| `change_speed` | `speed`: .25–4; video timestamps and audio tempo |
| `apply_transition` | two clips; `duration=.5`, `offset`, `type=fade`/wipeleft/slideright/dissolve |
| `color_grade` | `preset=natural`/warm_cinematic/travel_cinematic/travel_dynamic/documentary/minimal, `intensity=.6` |
| `add_text` | literal `text`, `end`, optional `start=0`,`fontSize=48`,`position=bottom-center`/center/top-center |
| `add_music`, `mix_audio` | two inputs, both with audio; `volume=.25` (music) or 1 (mix), `ambientVolume=1` |
| `normalize_audio` | `integrated=-16` LUFS, single-pass loudnorm |
| `generate_thumbnail` | video: `timestamp=0`,`width=480`; returns frame result |

Merge and transitions require identical geometry and FPS; normalize inputs beforehand. Missing audio is replaced by silence during joins. Transition offset must equal first duration minus transition duration; audio uses acrossfade. Out-of-bounds crops and incompatible codecs fail through FFmpeg. add_music is a finite mix; music is neither looped nor licensed by this engine. Only supply authorized files. Text is written to a job-local text file, with FFmpeg text expansion disabled; text never becomes a filter expression. Font availability depends on container fonts. Natural/documentary/minimal/dynamic color grades leave color unchanged; warm presets add subtle warmth and contrast.

## Image operations

`resize_image`, `crop_image`, `normalize_orientation`, `adjust_image`, `generate_thumbnail`, `create_carousel`. Options: `width`,`height`,`fit=contain` (cover/inside also accepted), `quality=90` (1–100), `brightness=1` (.1–3), `saturation=1` (0–3), `contrast=1` (.1–3). Crop additionally requires integer `left`,`top`,`width`,`height`. Thumbnail default width 480. Resize requires a dimension. Carousel accepts 1–20 ordered images, emits 1080×1350 (or `height=1080`) JPEG files plus an explicit ordered JSON manifest. Contain uses a white background and preserves the full image.

## Validation

`npx tsx --test tests/media-*.test.ts` covers bounded sampling, timestamp validation, probe rotation, strict unsafe-option rejection, cache escape rejection and real Sharp orientation/metadata/carousel behavior. FFmpeg/FFprobe integration requires deployment binaries and must be run separately on the NAS; these unit tests do not establish camera or hardware compatibility.
