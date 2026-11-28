const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");

test("API page documents the production Receitando API", () => {
  const html = read("api/index.html");

  assert.match(html, /https:\/\/api\.receitando\.miguelpita\.com\.br/);
  assert.match(html, /\/api\/health/);
  assert.match(html, /\/api\/ingredients/);
  assert.match(html, /\/api\/recipes/);
  assert.match(html, /\/api\/recipes\/:slug/);
  assert.match(html, /\/api\/recipes\/match/);
  assert.match(html, /\/api\/auth\/register/);
  assert.match(html, /\/api\/auth\/login/);
  assert.match(html, /\/api\/auth\/me/);
  assert.match(html, /\/api\/auth\/logout/);
});

test("API page documents the Pitou and AcertÔ APIs", () => {
  const html = read("api/index.html");

  assert.match(html, /https:\/\/pitou\.com\.br/);
  assert.match(html, /https:\/\/github\.com\/pitado\/pitou/);
  assert.match(html, /\/api\/painel\/orders/);
  assert.match(html, /\/api\/tracking\/:token/);
  assert.match(html, /\/api\/courier\/:token/);
  assert.match(html, /https:\/\/www\.acerto\.site/);
  assert.match(html, /\/api\/groups/);
});

test("API page links to production app and source", () => {
  const html = read("api/index.html");

  assert.match(html, /https:\/\/receitando\.miguelpita\.com\.br/);
  assert.match(html, /https:\/\/github\.com\/pitado\/receitando/);
});

test("contact page exposes the canonical contact channels", () => {
  const html = read("contact/index.html");

  assert.match(html, /mailto:contato@miguelpita\.com\.br/);
  assert.match(html, /https:\/\/github\.com\/pitado/);
});

test("internal pages reuse the procedural DNA theme", () => {
  for (const file of ["api/index.html", "contact/index.html", "notes/index.html"]) {
    const html = read(file);

    assert.match(html, /adaptive-profile\.js/);
    assert.match(html, /topology-v11\.js/);
    assert.match(html, /presence-v11\.1\.js/);
    assert.match(html, /grammar-v12\.js/);
    assert.match(html, /internal-theme\.js/);
  }
});

test("notes persistence is configured with Cloudflare D1", () => {
  const wrangler = read("wrangler.jsonc");
  const ignoredAssets = read(".assetsignore");

  assert.match(wrangler, /"main": "worker\.js"/);
  assert.match(wrangler, /"binding": "ASSETS"/);
  assert.match(wrangler, /"binding": "NOTES_DB"/);
  assert.match(wrangler, /"database_id": "[0-9a-f-]{36}"/);
  // Sem run_worker_first: arquivos estáticos não passam pelo worker.
  assert.doesNotMatch(wrangler, /run_worker_first/);
  assert.match(ignoredAssets, /^worker\.js$/m);
});

test("notes editor talks to the notes API with the optional key", () => {
  const js = read("notes/notes.js");
  assert.match(js, /\/api\/notes\//);
  assert.match(js, /X-Notes-Key/);
});
