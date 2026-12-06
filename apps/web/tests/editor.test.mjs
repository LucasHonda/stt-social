import { test } from "node:test";
import assert from "node:assert/strict";
import {
  eligibleMedia,
  moveClip,
  removeClip,
  appendClip,
  trimClip,
  timelineDuration,
  contentPatch,
} from "../lib/editor.ts";
const hash = "a".repeat(64);
const media = [
  {
    id: "a",
    type: "VIDEO",
    remote_path: "library/a.mp4",
    sha256: hash,
    status: "READY",
    metadata: { duration: 20 },
  },
  {
    id: "b",
    type: "VIDEO",
    remote_path: "library/b.mp4",
    sha256: hash,
    status: "REQUIRES_REVIEW",
    metadata: { duration: 12 },
  },
  {
    id: "image",
    type: "IMAGE",
    remote_path: "library/a.jpg",
    sha256: hash,
    status: "READY",
  },
];
const clip = (
  id,
  path,
  start,
  end,
  transition = { type: "cut", duration: 0 },
) => ({
  id,
  source: { provider: "mega", path },
  start,
  end,
  speed: 1,
  transition,
});
const timeline = () => ({
  schemaVersion: "1.0",
  projectId: "project",
  title: "Original",
  audio: { ambientVolume: 1 },
  timeline: [
    clip("a-first", "library/a.mp4", 0, 5),
    clip("b", "library/b.mp4", 2, 6, { type: "crossfade", duration: 0.5 }),
    clip("a-second", "library/a.mp4", 10, 14, {
      type: "crossfade",
      duration: 0.5,
    }),
  ],
});
test("reorder changes the saved source order while retaining separate segments from one video", () => {
  const original = timeline();
  const moved = moveClip(original, 2, -1);
  const saved = contentPatch("REEL", "Caption", ["a", "b"], moved, media);
  assert.deepEqual(
    saved.timeline.timeline.map((c) => c.id),
    ["a-first", "a-second", "b"],
  );
  assert.deepEqual(saved.mediaIds, ["a", "b"]);
  assert.equal(saved.timeline.timeline[1].start, 10);
  assert.equal(saved.timeline.timeline[1].end, 14);
  assert.deepEqual(original, timeline());
  assert.deepEqual(saved.timeline.audio, original.audio);
});
test("removing the first clip normalizes the new first transition and preserves the other segment", () => {
  const removed = removeClip(timeline(), 0);
  const saved = contentPatch("REEL", "Caption", [], removed, media);
  assert.deepEqual(
    saved.timeline.timeline.map((c) => c.id),
    ["b", "a-second"],
  );
  assert.deepEqual(saved.timeline.timeline[0].transition, {
    type: "cut",
    duration: 0,
  });
  assert.deepEqual(saved.mediaIds, ["b", "a"]);
  assert.equal(timelineDuration(removed), 7.5);
});
test("adding the same inspected video creates a distinct clip without duplicate media IDs", () => {
  const added = appendClip(timeline(), media[0], "a-third");
  const saved = contentPatch("REEL", "Caption", [], added, media);
  assert.equal(saved.timeline.timeline.length, 4);
  assert.equal(saved.timeline.timeline[3].id, "a-third");
  assert.equal(saved.timeline.timeline[3].end, 5);
  assert.deepEqual(saved.mediaIds, ["a", "b"]);
  assert.throws(() => appendClip(added, media[0], "a-third"), /identificador/i);
});
test("source picker rejects photos and uninspected or quarantined videos for Reels", () => {
  assert.deepEqual(
    media.filter((m) => eligibleMedia("REEL", m)).map((m) => m.id),
    ["a", "b"],
  );
  assert.equal(eligibleMedia("REEL", { ...media[0], sha256: null }), false);
  assert.equal(
    eligibleMedia("REEL", { ...media[0], metadata: { duration: Infinity } }),
    false,
  );
  assert.equal(
    eligibleMedia("REEL", { ...media[0], status: "QUARANTINED" }),
    false,
  );
  assert.equal(
    eligibleMedia("REEL", { ...media[0], metadata: { duration: null } }),
    false,
  );
  assert.deepEqual(
    media.filter((m) => eligibleMedia("CAROUSEL", m)).map((m) => m.id),
    ["image"],
  );
  assert.equal(eligibleMedia("PHOTO", media[0]), false);
  assert.throws(() => appendClip(timeline(), media[2], "invalid"), /vídeo/i);
});
test("trim changes remain within inspected bounds and clear impossible overlaps", () => {
  const trimmed = trimClip(timeline(), 1, { end: 2.2 }, 12);
  assert.equal(trimmed.timeline[1].end, 2.2);
  assert.deepEqual(trimmed.timeline[1].transition, {
    type: "cut",
    duration: 0,
  });
  assert.deepEqual(trimmed.timeline[2].transition, {
    type: "cut",
    duration: 0,
  });
  const bounded = trimClip(trimmed, 1, { end: 200 }, 12);
  assert.equal(bounded.timeline[1].end, 12);
  const start = trimClip(bounded, 1, { start: 100 }, 12);
  assert.equal(start.timeline[1].start, 11.9);
  assert.throws(
    () =>
      contentPatch(
        "REEL",
        "Caption",
        [],
        { ...timeline(), timeline: [clip("bad", "library/a.mp4", 0, 21)] },
        media,
      ),
    /duração/i,
  );
});
test("duration subtracts incoming crossfades and accounts for playback speed", () => {
  const value = timeline();
  value.timeline[1].speed = 2;
  assert.equal(timelineDuration(value), 10);
  assert.equal(timelineDuration(moveClip(value, 1, -1)), 10.5);
});
test("PHOTO/CAROUSEL save image order without sending an obsolete Reel timeline", () => {
  const images = [
    media[2],
    { ...media[2], id: "image2", remote_path: "library/b.jpg" },
  ];
  assert.deepEqual(
    contentPatch(
      "CAROUSEL",
      "Caption",
      ["image2", "image"],
      timeline(),
      images,
    ),
    { caption: "Caption", mediaIds: ["image2", "image"] },
  );
  assert.throws(
    () => contentPatch("REEL", "Caption", [], null, media),
    /timeline/i,
  );
  assert.throws(
    () =>
      contentPatch(
        "REEL",
        "Caption",
        [],
        { ...timeline(), timeline: [] },
        media,
      ),
    /segmento/i,
  );
});

test('photo selection refuses unprocessed files even before AI analysis',()=>{
 assert.equal(eligibleMedia('PHOTO',{type:'IMAGE',id:'pending',status:'DISCOVERED'}),false);
 assert.equal(eligibleMedia('CAROUSEL',{type:'IMAGE',id:'pending',status:'INSPECTING',sha256:'a'.repeat(64)}),false);
 assert.equal(eligibleMedia('PHOTO',{type:'IMAGE',id:'ready',status:'REQUIRES_REVIEW',sha256:'a'.repeat(64)}),true);
});
