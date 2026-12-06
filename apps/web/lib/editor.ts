export type EditorMedia = {
  id: string;
  type: string;
  remote_path: string;
  sha256?: string | null;
  status?: string;
  deleted_at?: unknown;
  metadata?: { duration?: unknown };
  [key: string]: any;
};
export type EditorClip = {
  id: string;
  source: { provider: string; path: string };
  start: number;
  end: number;
  speed?: number;
  transition?: { type: string; duration: number };
  [key: string]: any;
};
export type EditorTimeline = { timeline: EditorClip[]; [key: string]: any };
const cut = () => ({ type: "cut", duration: 0 });
const clipDuration = (clip: EditorClip) =>
  (clip.end - clip.start) / (clip.speed ?? 1);
export function eligibleMedia(type: string, media: EditorMedia) {
  if (media.deleted_at || media.status === "QUARANTINED") return false;
  if (type !== "REEL") return media.type === "IMAGE" && /^[a-f0-9]{64}$/i.test(media.sha256 || "") && ["READY","REQUIRES_REVIEW"].includes(media.status || "");
  const duration = Number(media.metadata?.duration);
  return (
    media.type === "VIDEO" &&
    /^[a-f0-9]{64}$/i.test(media.sha256 || "") &&
    Number.isFinite(duration) &&
    duration >= 0.1 &&
    !["DISCOVERED", "IMPORTING", "INSPECTING", "ANALYZING", "FAILED"].includes(
      media.status || "",
    )
  );
}
// Incoming transitions belong to their clip. Edits retain valid fades; a new
// first clip or an overlap that no longer fits becomes an ordinary cut.
export function normalizeTimeline(value: EditorTimeline): EditorTimeline {
  const clips: EditorClip[] = [];
  for (const [index, clip] of value.timeline.entries()) {
    const previous = clips[index - 1],
      fade = clip.transition;
    const available = previous
      ? clipDuration(previous) - (previous.transition?.duration ?? 0)
      : 0;
    const valid =
      index > 0 &&
      fade?.type === "crossfade" &&
      Number.isFinite(fade.duration) &&
      fade.duration > 0 &&
      fade.duration <= 2 &&
      fade.duration < Math.min(clipDuration(clip), available);
    clips.push({ ...clip, transition: valid ? { ...fade } : cut() });
  }
  return { ...value, timeline: clips };
}
export function moveClip(
  value: EditorTimeline,
  index: number,
  direction: number,
) {
  const clips = [...value.timeline],
    target = index + direction;
  if (
    index < 0 ||
    index >= clips.length ||
    target < 0 ||
    target >= clips.length
  )
    return value;
  [clips[index], clips[target]] = [clips[target], clips[index]];
  return normalizeTimeline({ ...value, timeline: clips });
}
export function removeClip(value: EditorTimeline, index: number) {
  return normalizeTimeline({
    ...value,
    timeline: value.timeline.filter((_, at) => at !== index),
  });
}
export function appendClip(
  value: EditorTimeline,
  media: EditorMedia,
  id: string,
) {
  if (!eligibleMedia("REEL", media))
    throw Error(
      "Selecione um vídeo inspecionado com duração e integridade verificadas.",
    );
  if (value.timeline.some((clip) => clip.id === id))
    throw Error("O identificador do segmento deve ser único.");
  // A visible five-second starting trim avoids silently adding a whole long video.
  return normalizeTimeline({
    ...value,
    timeline: [
      ...value.timeline,
      {
        id,
        source: { provider: "mega", path: media.remote_path },
        start: 0,
        end: Math.min(5, Number(media.metadata?.duration)),
        speed: 1,
        transition: cut(),
      },
    ],
  });
}
export function trimClip(
  value: EditorTimeline,
  index: number,
  change: { start?: number; end?: number },
  sourceDuration: number,
) {
  if (!Number.isFinite(sourceDuration) || sourceDuration < 0.1) return value;
  const clips = value.timeline.map((clip, at) => {
    if (at !== index) return clip;
    const minimum = 0.1 * (clip.speed ?? 1);
    let start = clip.start,
      end = Math.min(sourceDuration, clip.end);
    if (change.start !== undefined && Number.isFinite(change.start))
      start = Math.max(0, Math.min(change.start, end - minimum));
    if (change.end !== undefined && Number.isFinite(change.end))
      end = Math.max(start + minimum, Math.min(change.end, sourceDuration));
    return { ...clip, start, end };
  });
  return normalizeTimeline({ ...value, timeline: clips });
}
export function timelineDuration(value: EditorTimeline) {
  return value.timeline.reduce(
    (sum, clip) => sum + clipDuration(clip) - (clip.transition?.duration ?? 0),
    0,
  );
}
export function timelineMediaIds(value: EditorTimeline, media: EditorMedia[]) {
  return [
    ...new Set(
      value.timeline.map((clip) => {
        const source = media.find(
          (item) => item.remote_path === clip.source.path,
        );
        if (!source || !eligibleMedia("REEL", source))
          throw Error(
            "Uma fonte da timeline não está disponível como vídeo inspecionado.",
          );
        const length = clipDuration(clip);
        if (
          !Number.isFinite(clip.start) ||
          !Number.isFinite(clip.end) ||
          clip.start < 0 ||
          !Number.isFinite(length) ||
          length < 0.1 - 1e-9 ||
          clip.end > Number(source.metadata?.duration) + 0.01
        )
          throw Error(
            "Confira a duração e os pontos de entrada e saída dos segmentos.",
          );
        return source.id;
      }),
    ),
  ];
}
export function contentPatch(
  type: string,
  caption: string,
  ids: string[],
  value: EditorTimeline | null,
  media: EditorMedia[],
) {
  if (type !== "REEL") {
    if (
      !ids.length ||
      ids.some(
        (id) =>
          !media.some((item) => item.id === id && eligibleMedia(type, item)),
      )
    )
      throw Error("Selecione imagens disponíveis para este formato.");
    return { caption, mediaIds: [...new Set(ids)] };
  }
  if (!value) throw Error("A timeline do Reel ainda não está disponível.");
  if (!value.timeline.length)
    throw Error("Adicione pelo menos um segmento ao Reel.");
  const timeline = normalizeTimeline(value),
    mediaIds = timelineMediaIds(timeline, media);
  const duration = timelineDuration(timeline);
  if (duration < 0.1 || duration > 600)
    throw Error("A duração final deve ficar entre 0,1 e 600 segundos.");
  return { caption, mediaIds, timeline };
}
