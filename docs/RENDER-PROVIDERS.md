# Render providers

`IntelVAAPIProvider` and `LocalCPUProvider` implement `RenderProvider` from `src/contracts.ts`: capability detection, availability, rendering and cancellation. `getProviders()` returns real capability probes, cached for at most 60 seconds. Each probe encodes two generated frames with the actual encoder. File existence and FFmpeg's encoder list do not establish availability.

Intel uses `/dev/dri/renderD128`, `LIBVA_DRIVER_NAME=i965`, `h264_vaapi` and H.264 High profile. The worker image requires the complete i965 shaders package: the initial Ubuntu DFSG driver advertised H.264 encoding but aborted inside the real encode. The runtime image with `i965-va-driver-shaders` passed actual encoding; see `BENCHMARKS.md` for hardware evidence and measured scenarios. The host driver is unchanged.

Complex timelines execute trims, speed, aspect-preserving fit, color, transitions and text in CPU filters. Frames are uploaded once at the graph output for VAAPI encoding. These results record `acceleration: ["encode"]`; CPU records `[]`.

A narrow one-clip fast path uses hardware decoding, `scale_vaapi` and encoding, recording `acceleration: ["decode", "scale", "encode"]` only after success. It requires speed 1, no overlays, no color preset, no music, unrotated SDR H.264 or 8-bit HEVC in `yuv420p`/`nv12`, explicit square pixels, and exactly matching source/output aspect ratios. Matching ratios make every fit mode equivalent without deformation. Seeking uses the validated clip start; output duration is bounded by its trim. Volume, normalization and generated silence remain audio CPU operations. Other clips retain the general graph. Hardware fallback always uses the original CPU graph, never the hardware filter graph.

The fast path sets BT.709 matrix, primaries, transfer and limited range directly on `scale_vaapi`. It omits global output color flags: FFmpeg 8 otherwise inserts a software conversion after the hardware filter and fails with an unsupported VAAPI-to-software conversion. The general CPU-filter graph retains its existing output color flags.

CPU uses `libx264`, `yuv420p`, two encoder threads, and the validated timeline's preset/CRF. Both providers encode AAC, remove inherited metadata and enable MP4 fast start. Encodes receive real FFmpeg progress, cancellation signal, bounded timeout and a working directory inside the authorized cache.

`renderTimeline` validates the timeline and inspected source integrity/duration, then compiles a fixed graph and chooses the provider. Explicit `cpu` skips the Intel probe. `auto`/`intel_vaapi` use Intel when its real probe succeeds. If the probe fails and fallback is enabled, CPU runs with `fallbackFrom: "intel_vaapi"`. After encoding starts, fallback is permitted only for recognized hardware/device/driver availability errors. Invalid media, invalid filters, malformed timelines, timeouts and cancellation do not trigger fallback.

Text is stored in exclusive randomly named UTF-8 files in the job work directory, passed as generated basenames with `expansion=none`, and removed in `finally`. Text content and source paths never become FFmpeg filter syntax. `RenderRequest.args` is an internal trusted compiler boundary; it is not an API for accepting caller-provided FFmpeg arguments. Intel expects the compiler's `[vout]` video output and adds the `nv12,hwupload` stage itself.

To add a provider, implement the interface with a real encode probe, cancellation, bounded resource use, actual stage reporting and narrowly classified recoverable errors. Extend the provider name contract and schema intentionally. Nvidia and cloud providers are not implemented.
