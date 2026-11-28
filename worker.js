// Notes estilo Dontpad: cada endereço /notes/<nome> é uma nota salva no D1.
//
// Opcional: definindo o secret NOTES_PASSWORD no worker
// (`wrangler secret put NOTES_PASSWORD`), ler e editar notas passa a exigir
// essa senha no cabeçalho X-Notes-Key. Sem o secret, funciona aberto como
// o Dontpad: quem tiver o endereço lê e edita.

const NOTE_SLUG = /^[a-z0-9_-]{1,48}$/;
const MAX_NOTE_BYTES = 100000;

function json(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers
    }
  });
}

export function noteSlugFromPath(pathname, prefix) {
  if (!pathname.startsWith(prefix)) return null;

  const raw = pathname.slice(prefix.length).replace(/\/$/, "");
  if (!raw || raw.includes("/")) return null;

  let slug;
  try {
    slug = decodeURIComponent(raw);
  }
  catch {
    return null;
  }

  return NOTE_SLUG.test(slug) ? slug : null;
}

function isSameOriginWrite(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;

  try {
    return new URL(origin).host === new URL(request.url).host;
  }
  catch {
    return false;
  }
}

async function sameSecret(given, expected) {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(given)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected))
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

async function isAuthorized(request, env) {
  const password = env.NOTES_PASSWORD;
  if (!password) return true;

  const given = request.headers.get("X-Notes-Key") || "";
  return sameSecret(given, password);
}

export async function handleNotesApi(request, env, slug) {
  const db = env.NOTES_DB;
  if (!db) {
    return json(
      { error: "Notes storage is not configured.", code: "NOTES_STORAGE_UNAVAILABLE" },
      503
    );
  }

  if (!(await isAuthorized(request, env))) {
    return json({ error: "Senha necessária.", code: "NOTES_LOCKED" }, 401);
  }

  if (request.method === "GET" || request.method === "HEAD") {
    const row = await db
      .prepare("SELECT content, updated_at FROM notes WHERE slug = ?")
      .bind(slug)
      .first();

    if (!row) {
      return json({ error: "Note not found.", code: "NOTE_NOT_FOUND" }, 404);
    }

    return json({ content: row.content, updatedAt: row.updated_at });
  }

  if (request.method === "PUT" || request.method === "DELETE") {
    if (!isSameOriginWrite(request)) {
      return json({ error: "Cross-origin write blocked." }, 403);
    }
  }

  if (request.method === "PUT") {
    let body;
    try {
      body = await request.json();
    }
    catch {
      return json({ error: "Invalid JSON." }, 400);
    }

    if (!body || typeof body.content !== "string") {
      return json({ error: "content must be a string." }, 400);
    }

    const byteLength = new TextEncoder().encode(body.content).byteLength;
    if (byteLength > MAX_NOTE_BYTES) {
      return json({ error: "Note is too large.", maxBytes: MAX_NOTE_BYTES }, 413);
    }

    const updatedAt = new Date().toISOString();

    await db
      .prepare(
        "INSERT INTO notes (slug, content, updated_at) VALUES (?1, ?2, ?3) " +
        "ON CONFLICT(slug) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at"
      )
      .bind(slug, body.content, updatedAt)
      .run();

    return json({ ok: true, updatedAt });
  }

  if (request.method === "DELETE") {
    await db.prepare("DELETE FROM notes WHERE slug = ?").bind(slug).run();
    return json({ ok: true });
  }

  return json({ error: "Method not allowed." }, 405, { "Allow": "GET, PUT, DELETE" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/notes/")) {
      const slug = noteSlugFromPath(url.pathname, "/api/notes/");
      if (!slug) return json({ error: "Invalid note name." }, 400);
      return handleNotesApi(request, env, slug);
    }

    // /notes/<nome> não existe como arquivo: entrega o editor de /notes/.
    // Importante pedir "/notes/" (e não "/notes/index.html"), senão os
    // assets respondem com redirect e a nota se perde.
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      noteSlugFromPath(url.pathname, "/notes/")
    ) {
      const editor = new URL("/notes/", url);
      return env.ASSETS.fetch(new Request(editor, request));
    }

    return env.ASSETS.fetch(request);
  }
};
