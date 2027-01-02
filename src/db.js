import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_LIMITS, DEFAULT_PROJECT_SETTINGS } from './config.js';

const JSON_COLS = new Set(['settings', 'depends_on', 'review', 'meta', 'connections', 'goal', 'files', 'proof']);
const parse = (row) => {
  if (!row) return row;
  const out = { ...row };
  for (const k of Object.keys(out)) if (JSON_COLS.has(k) && out[k] != null) out[k] = JSON.parse(out[k]);
  return out;
};
const enc = (k, v) => (JSON_COLS.has(k) && v != null ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : v ?? null);

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE,
      settings TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id),
      author TEXT NOT NULL, text TEXT NOT NULL, run_id INTEGER, meta TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id),
      title TEXT NOT NULL, summary TEXT, status TEXT NOT NULL, branch TEXT, base TEXT, base_sha TEXT, worktree TEXT,
      error TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES runs(id), key TEXT NOT NULL,
      title TEXT NOT NULL, instructions TEXT NOT NULL, kind TEXT NOT NULL, provider TEXT NOT NULL, model TEXT, effort TEXT,
      subagents INTEGER, needs_review INTEGER, reason TEXT, depends_on TEXT NOT NULL, status TEXT NOT NULL,
      result TEXT, review TEXT, error TEXT);
    CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, run_id INTEGER, task_id INTEGER,
      role TEXT NOT NULL, provider TEXT NOT NULL, model TEXT, fresh_tokens INTEGER NOT NULL, cached_tokens INTEGER NOT NULL,
      output_tokens INTEGER NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS inbox(id TEXT PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id), text TEXT NOT NULL,
      created_at INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS chunks(project_id INTEGER NOT NULL, hash TEXT NOT NULL, vec BLOB NOT NULL, PRIMARY KEY(project_id, hash));
    CREATE TABLE IF NOT EXISTS memory(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id),
      text TEXT NOT NULL, author TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS board(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id), run_id INTEGER, task_id INTEGER,
      author TEXT NOT NULL, who TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS board_run ON board(run_id, id);
    CREATE TABLE IF NOT EXISTS notes(project_id INTEGER NOT NULL, hash TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY(project_id, hash));
    CREATE INDEX IF NOT EXISTS messages_project ON messages(project_id, id);
    CREATE INDEX IF NOT EXISTS runs_project ON runs(project_id, id);
    CREATE INDEX IF NOT EXISTS tasks_run ON tasks(run_id, id);
    CREATE INDEX IF NOT EXISTS usage_project ON usage(project_id, created_at);
  `);
  const column = (table, name, type) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  };
  column('projects', 'pinned', 'INTEGER NOT NULL DEFAULT 0');
  column('projects', 'gitdir', 'TEXT');
  column('projects', 'goal', 'TEXT'); // objetivo del modo «no parar»: { text, state: on|paused|done, rounds, … }
  column('projects', 'archived', 'INTEGER NOT NULL DEFAULT 0');
  column('runs', 'trouble', 'TEXT'); // por qué no se pudo integrar: 'choque', 'permisos', 'guardar', 'tuyos' u 'otro'
  column('inbox', 'kind', 'TEXT'); // a quién va: null, 'local' o 'context'
  column('inbox', 'files', 'TEXT'); // lo que lleva adjunto
  column('runs', 'proof', 'TEXT'); // cómo se comprueba sin gastar cuota: { dir, cmd, ok, tries }
  column('tasks', 'files', "TEXT NOT NULL DEFAULT '[]'"); // su zona: lo que solo toca esa tarea
  column('tasks', 'slot', 'TEXT'); // la copia propia en la que escribe; null, la principal del trabajo
  column('tasks', 'who', 'TEXT'); // cómo firma en el tablón: «Codex 2»
  column('tasks', 'ask', 'INTEGER'); // el mensaje de la persona del que sale: quien la hace lo lee tal cual
  column('board', 'to_task', 'INTEGER'); // a quién va; null, a todas
  column('board', 'to_who', 'TEXT');
  column('board', 'reply_to', 'INTEGER'); // a qué mensaje contesta
  column('board', 'open', 'INTEGER NOT NULL DEFAULT 0'); // hilo que espera respuesta o acuerdo
  column('tasks', 'started_at', 'INTEGER');
  column('tasks', 'finished_at', 'INTEGER');
  column('tasks', 'base_sha', 'TEXT'); // desde dónde empezó: si está, lo hecho a medias se conserva
  column('tasks', 'fixed', 'INTEGER NOT NULL DEFAULT 0');
  column('tasks', 'connections', "TEXT NOT NULL DEFAULT '[]'");
  const all = (sql, ...p) => db.prepare(sql).all(...p).map(parse);
  const get = (sql, ...p) => parse(db.prepare(sql).get(...p));
  // table y las claves vienen siempre del código, nunca de la petición.
  const insert = (table, row) => {
    const ks = Object.keys(row);
    const r = db.prepare(`INSERT INTO ${table}(${ks.join(',')}) VALUES(${ks.map(() => '?').join(',')})`)
      .run(...ks.map((k) => enc(k, row[k])));
    return Number(r.lastInsertRowid);
  };
  const update = (table, id, row) => {
    const ks = Object.keys(row);
    db.prepare(`UPDATE ${table} SET ${ks.map((k) => `${k}=?`).join(',')} WHERE id=?`).run(...ks.map((k) => enc(k, row[k])), id);
  };
  const project = (id) => {
    const p = get('SELECT * FROM projects WHERE id=?', id);
    if (p) { p.settings = { ...DEFAULT_PROJECT_SETTINGS, ...p.settings }; p.memory = all('SELECT id, text, author FROM memory WHERE project_id=? ORDER BY id', id); }
    return p;
  };
  // Aviso de versiones anteriores: ahora las copias de trabajo sí llevan esos archivos.
  db.prepare("DELETE FROM messages WHERE author='system' AND text LIKE 'Esta carpeta pesa mucho, así que la copia de trabajo no lleva%'").run();
  return {
    db, all, get, insert, update, project,
    close: () => db.close(),
    run: (id) => get('SELECT * FROM runs WHERE id=?', id),
    /** Pasa las tareas de un plan a otro trabajo, detrás de las suyas, y quita el plan. */
    joinRun(from, to) {
      for (const t of this.tasks(from)) update('tasks', t.id, { run_id: to, key: `${t.key}+${from}`, depends_on: t.depends_on.map((k) => `${k}+${from}`) });
      db.prepare('UPDATE board SET run_id=? WHERE run_id=?').run(to, from);
      db.prepare("DELETE FROM messages WHERE run_id=?").run(from);
      db.prepare('DELETE FROM runs WHERE id=?').run(from);
    },
    tasks: (runId) => all('SELECT * FROM tasks WHERE run_id=? ORDER BY id', runId),
    limits() {
      const v = this.kv('limits') ?? {};
      return { claude: { ...DEFAULT_LIMITS.claude, ...v.claude }, codex: { ...DEFAULT_LIMITS.codex, ...v.codex } };
    },
    setLimits(v) { this.setKv('limits', v); },
    kv: (key) => { const r = db.prepare('SELECT value FROM kv WHERE key=?').get(key); return r ? JSON.parse(r.value) : null; },
    setKv(key, v) { db.prepare('INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(v)); },
    /** Mensajes que llegan con su propio número: si el móvil lo envía dos veces, solo cuenta una. */
    receive(id, projectId, text, kind = null, files = []) {
      db.prepare('DELETE FROM inbox WHERE done=1 AND created_at<?').run(Date.now() - 30 * 864e5);
      return db.prepare('INSERT OR IGNORE INTO inbox(id, project_id, text, kind, files, created_at) VALUES(?,?,?,?,?,?)').run(id, projectId, text, kind, files.length ? JSON.stringify(files) : null, Date.now()).changes > 0;
    },
    waiting: (projectId) => all('SELECT id, text, kind, files FROM inbox WHERE project_id=? AND done=0 ORDER BY rowid', projectId),
    taken: (id) => db.prepare('UPDATE inbox SET done=1 WHERE id=?').run(id),
    /** Guarda una decisión duradera; las más antiguas salen al pasar de 40. */
    remember(projectId, text, author) {
      const t = text.trim().replace(/\s+/g, ' ').slice(0, 300);
      if (!t || get('SELECT id FROM memory WHERE project_id=? AND text=? COLLATE NOCASE', projectId, t)) return false;
      insert('memory', { project_id: projectId, text: t, author, created_at: Date.now() });
      db.prepare('DELETE FROM memory WHERE project_id=? AND id NOT IN (SELECT id FROM memory WHERE project_id=? ORDER BY id DESC LIMIT 40)').run(projectId, projectId);
      return true;
    },
    forget: (projectId, id) => db.prepare('DELETE FROM memory WHERE project_id=? AND id=?').run(projectId, id),
    /** Cómo le ha ido a cada IA en tareas terminadas: base real para el reparto. Revisarse a sí misma no cuenta. */
    record: (projectId) => all(`SELECT t.provider, t.model, t.kind, COUNT(*) n, SUM(t.needs_review AND COALESCE(json_extract(t.review,'$.by'),'')<>t.provider) reviewed,
        SUM(t.needs_review AND COALESCE(json_extract(t.review,'$.by'),'')<>t.provider AND t.fixed=0 AND json_extract(t.review,'$.approved')=1) first, SUM(t.needs_review AND COALESCE(json_extract(t.review,'$.by'),'')<>t.provider AND COALESCE(json_extract(t.review,'$.approved'),0)=0) bad,
        CAST(AVG(t.finished_at-t.started_at) AS INTEGER) ms,
        CAST(AVG((SELECT COALESCE(SUM(u.fresh_tokens+u.output_tokens),0) FROM usage u WHERE u.task_id=t.id AND u.provider=t.provider AND u.role IN ('hacer','corregir'))) AS INTEGER) tokens
      FROM tasks t JOIN runs r ON r.id=t.run_id WHERE t.status='done' AND t.started_at IS NOT NULL AND (? IS NULL OR r.project_id=?)
      GROUP BY t.provider, t.model, t.kind ORDER BY n DESC`, projectId ?? null, projectId ?? null),
    saveChunk: (projectId, hash, vec) => db.prepare('INSERT OR REPLACE INTO chunks VALUES(?,?,?)').run(projectId, hash, vec),
    pruneChunks(projectId, keep) {
      const del = db.prepare('DELETE FROM chunks WHERE project_id=? AND hash=?');
      for (const { hash } of all('SELECT hash FROM chunks WHERE project_id=?', projectId)) if (!keep.has(hash)) del.run(projectId, hash);
    },
    weekTokens(projectId, provider) {
      return db.prepare('SELECT COALESCE(SUM(fresh_tokens+output_tokens),0) n FROM usage WHERE project_id=? AND provider=? AND created_at>?')
        .get(projectId, provider, Date.now() - 7 * 864e5).n;
    },
  };
}
