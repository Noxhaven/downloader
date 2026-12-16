const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const app = require("../app.js");

const src = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

test("byte sizes from backups cannot crash formatting", () => {
  assert.equal(app.fmtBytes(null), "0 B");
  assert.equal(app.fmtBytes("nope"), "0 B");
  assert.equal(app.fmtBytes(-5), "0 B");
  assert.equal(app.fmtBytes(undefined), "0 B");
  assert.equal(app.fmtBytes(0), "0 B");
  assert.equal(app.fmtBytes(1536), "1.5 KB");
});

test("ratings stay in the 0 to 5 range the stars renderer can draw", () => {
  assert.equal(app.ratingStars(-1), "");
  assert.equal(app.ratingStars(0), "");
  assert.equal(app.ratingStars(100), "★★★★★");
  assert.equal(app.ratingStars(Infinity), "");
  assert.equal(app.ratingStars(4), "★★★★");
  assert.equal(app.clampRating(4.8), 4);
  assert.equal(app.clampRating("3"), 3);
  assert.equal(app.clampRating("nope"), 0);
});

test("links are limited to http and https, the check the first version had", () => {
  assert.equal(app.safeHttpUrl("javascript:alert(1)"), "");
  assert.equal(app.safeHttpUrl("JAVASCRIPT:alert(1)"), "");
  assert.equal(app.safeHttpUrl("data:text/html,hi"), "");
  assert.equal(app.safeHttpUrl("//example.com"), "");
  assert.equal(app.safeHttpUrl("https://example.com/a?b=1&c=2"), "https://example.com/a?b=1&c=2");
  assert.equal(app.safeHttpUrl("http://127.0.0.1:8080/a"), "http://127.0.0.1:8080/a");
  assert.equal(app.linkAnchorHtml("javascript:alert(1)"), "");
  assert.match(
    app.linkAnchorHtml("https://example.com/a?b=1&c=2"),
    /href="https:\/\/example.com\/a\?b=1&amp;c=2"/
  );
});

test("ids are escaped and only real blobs are treated as videos", () => {
  assert.equal(app.isStoredBlob({}), false);
  assert.equal(app.isStoredBlob(null), false);
  assert.equal(app.isStoredBlob(new Blob(["x"])), true);
  assert.equal(app.escapeHtml(`"><img>`), "&quot;&gt;&lt;img&gt;");
  assert.equal(app.escapeHtml(null), "");
});

test("render, import, and edit go through the boundary helpers", () => {
  assert.doesNotMatch(src, /data-id="\$\{item\.id\}"/);
  assert.match(src, /data-id="\$\{escapeHtml\(item\.id\)\}"/);
  assert.doesNotMatch(src, /"★"\.repeat\(item\.rating\)/);
  assert.match(src, /ratingStars\(item\.rating\)/);
  assert.match(src, /isStoredBlob\(item\.blob\)/);
  assert.match(src, /isStoredBlob\(restored\.blob\)/);
  assert.match(src, /Array\.isArray\(item\.tags\) \? item\.tags : \[\]/);
  assert.match(src, /url: safeHttpUrl\(item\.url\)/);
  assert.match(src, /safeHttpUrl\(document\.querySelector\("#linkUrl"\)\.value/);
  assert.match(src, /linkAnchorHtml\(item\.url\)/);
  assert.match(src, /item\.rating = clampRating\(/);
  assert.match(src, /typeof item !== "object"/);
});
