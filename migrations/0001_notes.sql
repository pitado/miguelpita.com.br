-- Tabela das notas estilo Dontpad (já aplicada no D1 "miguelpita-notes").
CREATE TABLE IF NOT EXISTS notes (
  slug TEXT PRIMARY KEY,
  content TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
