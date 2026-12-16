const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function shellAssets(swSource) {
  const match = swSource.match(/const ASSETS = (\[[\s\S]*?\]);/);
  assert.ok(match, "sw.js must declare const ASSETS");
  return JSON.parse(match[1]);
}

function loadServiceWorker(swSource) {
  const context = {
    self: {
      addEventListener() {},
      skipWaiting() {},
      clients: { claim() {} },
    },
    caches: {},
  };
  vm.createContext(context);
  vm.runInContext(swSource, context);
  return context;
}

test("only sw.js is the app service worker", () => {
  assert.equal(fs.existsSync(path.join(root, "service-worker.js")), false);
  const app = read("app.js");
  assert.match(app, /navigator\.serviceWorker\.register\("\.\/sw\.js"\)/);
  assert.doesNotMatch(app, /service-worker\.js/);
  assert.doesNotMatch(read("index.html"), /service-worker\.js/);
});

test("shell precache lists every file the page and manifest request", () => {
  const assets = shellAssets(read("sw.js"));
  const htmlRefs = [...read("index.html").matchAll(/\b(?:src|href)="(\.\/[^"]+)"/g)].map(m => m[1]);
  const icons = JSON.parse(read("manifest.webmanifest")).icons.map(icon => icon.src);
  for (const ref of [...htmlRefs, ...icons, "./", "./index.html"]) {
    assert.ok(assets.includes(ref), `missing precache entry ${ref}`);
  }
  for (const asset of assets) {
    if (asset === "./") continue;
    assert.equal(fs.existsSync(path.join(root, asset.replace(/^\.\//, ""))), true, asset);
  }
});

test("activation claims clients only after old caches are deleted", () => {
  const sw = read("sw.js");
  assert.match(sw, /addAll\(ASSETS\)\.then\(\(\) => self\.skipWaiting\(\)\)/);
  assert.doesNotMatch(sw, /self\.skipWaiting\(\);/);
  assert.match(sw, /\.then\(\(\) => self\.clients\.claim\(\)\)/);
  assert.doesNotMatch(sw, /self\.clients\.claim\(\);/);
});

test("shell cache stores only successful same-origin responses", () => {
  const sw = read("sw.js");
  assert.match(sw, /if \(shouldCacheGetResponse\(response\)\)/);
  const decide = loadServiceWorker(sw).shouldCacheGetResponse;
  assert.equal(typeof decide, "function");
  assert.equal(decide({ ok: true, status: 200, type: "basic" }), true);
  assert.equal(decide({ ok: false, status: 404, type: "basic" }), false);
  assert.equal(decide({ ok: false, status: 500, type: "basic" }), false);
  assert.equal(decide({ ok: false, status: 0, type: "opaque" }), false);
  assert.equal(decide({ ok: true, status: 200, type: "cors" }), false);
  assert.equal(decide({ ok: true, status: 200, type: "opaqueredirect" }), false);
  assert.equal(decide({ ok: true, status: 206, type: "basic" }), false);
  assert.equal(decide(null), false);
});
