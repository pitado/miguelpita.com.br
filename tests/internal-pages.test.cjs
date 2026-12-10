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

test("internal pages stay plain, without the art scripts", () => {
  for (const file of ["api/index.html", "contact/index.html", "notes/index.html", "work/index.html"]) {
    const html = read(file);

    assert.match(html, /internal\.css/);
    assert.doesNotMatch(html, /adaptive-profile\.js/);
    assert.doesNotMatch(html, /grammar-v12\.js/);
    assert.doesNotMatch(html, /class="[^"]*(panel|pill|eyebrow)/);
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

test("work page lists the production projects and studies", () => {
  const html = read("work/index.html");

  for (const url of [
    "https://pitou.com.br",
    "https://receitando.miguelpita.com.br",
    "https://www.acerto.site",
    "https://github.com/pitado/re.conecta",
    "https://github.com/pitado/jogoteca"
  ]) {
    assert.ok(html.includes(url), `faltou ${url}`);
  }
  assert.match(html, /\/api#pitou/);
  assert.match(html, /data-filter="all"/);
});

test("lab page links the notes tool and the home DNA", () => {
  const html = read("lab/index.html");
  const js = read("lab/lab.js");

  assert.match(html, /id="notesJump"/);
  assert.match(html, /id="dnaTraits"/);
  assert.match(js, /\/notes\//);
  assert.match(js, /MPAdaptiveArt/);
});

test("lab reads the home art profile to show this device's piece", () => {
  const html = read("lab/index.html");

  assert.match(html, /internal\.css/);
  assert.match(html, /adaptive-profile\.js/);
  assert.match(html, /grammar-v12\.js/);
  assert.match(html, /curation-v12\.1\.js/);
});

test("lab shows the gooey blob experiment", () => {
  const html = read("lab/index.html");
  const js = read("lab/blob.js");

  assert.match(html, /id="blobBox"/);
  assert.match(html, /id="blobCanvas"/);
  assert.match(html, /blob\.js/);
  assert.match(js, /smin/);
  assert.match(js, /prefers-reduced-motion/);
  assert.match(html, /id="blobPalettes"/);
  assert.match(html, /id="blobWheel"/);
  assert.match(html, /id="blobHarmony"/);
  assert.match(js, /hsvToHex/);
  for (const name of ["por-do-sol", "oceano", "lavanda", "aurora", "cereja"]) {
    assert.match(html, new RegExp(`data-palette="${name}"`));
    assert.match(js, new RegExp(`"${name}"`));
  }
});

test("notes page is just a bar and a textarea", () => {
  const html = read("notes/index.html");

  assert.match(html, /<textarea[^>]*id="noteBody"/);
  assert.match(html, /id="noteName"/);
  assert.match(html, /id="noteLock"/);
});

test("sobre page is indexable but stays out of the menus", () => {
  const html = read("sobre/index.html");

  assert.match(html, /<link rel="canonical" href="https:\/\/miguelpita\.com\.br\/sobre\/">/);
  assert.match(html, /"@type": "Person"/);
  assert.doesNotMatch(html, /noindex/);
  assert.match(read("sitemap.xml"), /https:\/\/miguelpita\.com\.br\/sobre\//);
  assert.match(read("robots.txt"), /Sitemap: https:\/\/miguelpita\.com\.br\/sitemap\.xml/);

  for (const file of ["index.html", "api/index.html", "contact/index.html", "lab/index.html", "work/index.html", "sobre/index.html"]) {
    assert.doesNotMatch(read(file), /href="\/sobre/);
  }
});

test("every page links the favicon set", () => {
  for (const file of ["index.html", "api/index.html", "contact/index.html", "lab/index.html", "notes/index.html", "work/index.html", "sobre/index.html"]) {
    const html = read(file);
    assert.match(html, /rel="icon" href="\/favicon\.ico"/);
    assert.match(html, /rel="apple-touch-icon"/);
    assert.match(html, /rel="manifest" href="\/site\.webmanifest"/);
  }
  for (const file of ["favicon.ico", "favicon-32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "site.webmanifest"]) {
    assert.ok(fs.existsSync(path.join(root, file)), file);
  }
});
