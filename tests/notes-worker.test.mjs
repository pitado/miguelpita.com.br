import assert from "node:assert/strict";
import test from "node:test";
import worker, { noteSlugFromPath } from "../worker.js";

// D1 falso, só o suficiente para o worker.
function fakeDb() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              const row = rows.get(args[0]);
              return row ? { content: row.content, updated_at: row.updated_at } : null;
            },
            async run() {
              if (sql.startsWith("INSERT")) rows.set(args[0], { content: args[1], updated_at: args[2] });
              if (sql.startsWith("DELETE")) rows.delete(args[0]);
              return { success: true };
            }
          };
        }
      };
    }
  };
}

function env(extra = {}) {
  const served = [];
  return {
    served,
    NOTES_DB: fakeDb(),
    ASSETS: { fetch: async req => { served.push(new URL(req.url).pathname); return new Response("asset"); } },
    ...extra
  };
}

const base = "https://miguelpita.com.br";

test("slug parsing accepts simple names and rejects the rest", () => {
  assert.equal(noteSlugFromPath("/api/notes/rascunho", "/api/notes/"), "rascunho");
  assert.equal(noteSlugFromPath("/notes/ideias/", "/notes/"), "ideias");
  assert.equal(noteSlugFromPath("/notes/a/b", "/notes/"), null);
  assert.equal(noteSlugFromPath("/notes/Maiuscula", "/notes/"), null);
  assert.equal(noteSlugFromPath("/notes/", "/notes/"), null);
});

test("save then load a note", async () => {
  const e = env();
  const put = await worker.fetch(new Request(base + "/api/notes/teste", {
    method: "PUT", body: JSON.stringify({ content: "olá" }), headers: { "Content-Type": "application/json" }
  }), e);
  assert.equal(put.status, 200);

  const get = await worker.fetch(new Request(base + "/api/notes/teste"), e);
  assert.equal(get.status, 200);
  assert.equal((await get.json()).content, "olá");

  const missing = await worker.fetch(new Request(base + "/api/notes/outra"), e);
  assert.equal(missing.status, 404);
});

test("cross-origin writes are blocked", async () => {
  const res = await worker.fetch(new Request(base + "/api/notes/teste", {
    method: "PUT", body: JSON.stringify({ content: "x" }), headers: { Origin: "https://evil.example" }
  }), env());
  assert.equal(res.status, 403);
});

test("password protects notes when NOTES_PASSWORD is set", async () => {
  const e = env({ NOTES_PASSWORD: "segredo" });
  assert.equal((await worker.fetch(new Request(base + "/api/notes/teste"), e)).status, 401);
  assert.equal((await worker.fetch(new Request(base + "/api/notes/teste", { headers: { "X-Notes-Key": "errada" } }), e)).status, 401);
  assert.equal((await worker.fetch(new Request(base + "/api/notes/teste", { headers: { "X-Notes-Key": "segredo" } }), e)).status, 404);
});

test("note pages serve the editor from /notes/ (not index.html, which redirects)", async () => {
  const e = env();
  await worker.fetch(new Request(base + "/notes/minha-nota"), e);
  await worker.fetch(new Request(base + "/contact/"), e);
  assert.deepEqual(e.served, ["/notes/", "/contact/"]);
});
