const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const app = require("../app.js");

const TWO_GB = 2 * 1024 * 1024 * 1024;

test("blank and generic MIME types still import known video extensions", () => {
  const mov = app.videoImportDecision({ name: "Clip.MOV", type: "", size: 2048 });
  assert.equal(mov.accept, true);
  assert.equal(mov.mime, "video/quicktime");
  const mp4 = app.videoImportDecision({ name: "clip.mp4", type: "application/octet-stream", size: 100 });
  assert.equal(mp4.accept, true);
  assert.equal(mp4.mime, "video/mp4");
  const mkv = app.videoImportDecision({ name: "film.mkv", type: "", size: 10 });
  assert.equal(mkv.accept, true);
  assert.equal(mkv.mime, "video/x-matroska");
});

test("non-videos and files over 2 GB are rejected", () => {
  assert.equal(app.MAX_VIDEO_BYTES, TWO_GB);
  assert.deepEqual(app.videoImportDecision({ name: "notes.txt", type: "", size: 10 }), {
    accept: false,
    reason: "not-video"
  });
  assert.equal(app.videoImportDecision({ name: "clip.mp4", type: "text/plain", size: 100 }).accept, false);
  const big = app.videoImportDecision({ name: "big.mp4", type: "video/mp4", size: TWO_GB + 1 });
  assert.equal(big.accept, false);
  assert.equal(big.reason, "too-large");
  const edge = app.videoImportDecision({ name: "edge.mp4", type: "video/mp4", size: TWO_GB });
  assert.equal(edge.accept, true);
  assert.equal(edge.mime, "video/mp4");
  const webm = app.videoImportDecision({ name: "a.webm", type: "video/webm", size: 10 });
  assert.equal(webm.accept, true);
  assert.equal(webm.mime, "video/webm");
});

test("importVideos uses the decision and skips rejected files", () => {
  const src = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const start = src.indexOf("async function importVideos");
  const end = src.indexOf("function releaseObjectUrls");
  const body = src.slice(start, end);
  const decisionAt = body.indexOf("videoImportDecision(file)");
  const continueAt = body.indexOf("continue");
  const putAt = body.indexOf("putItem(item)");
  assert.ok(decisionAt >= 0);
  assert.ok(continueAt > decisionAt);
  assert.ok(putAt > continueAt);
  assert.doesNotMatch(body, /startsWith\("video\/"\)/);
});
