// El tablón: donde las IAs se hablan mientras trabajan a la vez. También lo lee y escribe la persona.
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const time = (ms) => new Date(ms).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
export const line = (p, n = 600) => `[${time(p.created_at)}] ${p.who}: ${clip(p.text.replace(/\s*\n\s*/g, ' / '), n)}`;

export function createBoard({ db, emit }) {
  const bells = new Set(); // quien está esperando una respuesta
  const list = (runId, after = 0) => db.all('SELECT * FROM board WHERE run_id=? AND id>? ORDER BY id', runId, after);
  function post({ projectId, runId = null, taskId = null, author, who, kind = 'mensaje', text }) {
    const body = clip(String(text ?? '').trim(), 2000);
    if (!body) return;
    db.insert('board', { project_id: projectId, run_id: runId, task_id: taskId, author, who, kind, text: body, created_at: Date.now() });
    for (const b of [...bells]) if (b.runId === runId) b.ring();
    emit({ type: 'changed', projectId });
  }
  /** Lo último, para quien empieza: así no tiene que gastar una llamada en leerlo. */
  function digest(runId, max = 4000) {
    const out = [];
    for (const p of list(runId).reverse()) { const l = line(p); if ((max -= l.length) < 0) break; out.unshift(l); }
    return out.join('\n');
  }
  /** Cada agente tiene su sitio: solo ve lo que no ha leído, y nunca lo suyo. */
  function seat({ projectId, runId, taskId, author, who }) {
    let last = list(runId).at(-1)?.id ?? 0;
    const unread = () => { const p = list(runId, last); if (p.length) last = p.at(-1).id; return p.filter((x) => x.who !== who); };
    return {
      write: (text) => post({ projectId, runId, taskId, author, who, text }),
      unread: () => unread().map((p) => line(p, 1200)).join('\n'),
      /** Espera sin gastar: la llamada se queda abierta hasta que alguien escriba. */
      async read(seconds = 0) {
        const end = Date.now() + Math.min(120, Math.max(0, seconds)) * 1000;
        for (;;) {
          const p = unread(), left = end - Date.now();
          if (p.length || left <= 0) return p.map((x) => line(x, 1200)).join('\n');
          await new Promise((ok) => {
            const b = { runId, ring: () => { clearTimeout(t); bells.delete(b); ok(); } }, t = setTimeout(b.ring, left);
            t.unref(); bells.add(b);
          });
        }
      },
    };
  }
  return { post, list, digest, seat,
    /** Lo que se habló al planear pasa al trabajo que sale de ahí. */
    adopt: (projectId, runId) => db.db.prepare('UPDATE board SET run_id=? WHERE project_id=? AND run_id IS NULL').run(runId, projectId),
    clear: (projectId) => db.db.prepare('DELETE FROM board WHERE project_id=? AND run_id IS NULL').run(projectId),
    move: (from, to) => db.db.prepare('UPDATE board SET run_id=? WHERE run_id=?').run(to, from) };
}
