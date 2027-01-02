// El tablón: donde las IAs se hablan mientras trabajan a la vez. También lo lee y escribe la persona.
// Una pregunta, una propuesta, un desacuerdo o una revisión abren un hilo, que sigue abierto hasta que se contesta o se acuerda algo.
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const time = (ms) => new Date(ms).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
export const KINDS = ['aviso', 'pregunta', 'propuesta', 'desacuerdo', 'respuesta', 'acuerdo'];
const OPENS = new Set(['pregunta', 'propuesta', 'desacuerdo', 'revision']);
const SETTLES = { pregunta: ['respuesta', 'acuerdo'], revision: ['respuesta', 'acuerdo'], propuesta: ['acuerdo'], desacuerdo: ['acuerdo'] };
const LABEL = { pregunta: 'pregunta', propuesta: 'propuesta', desacuerdo: 'desacuerdo', respuesta: 'respuesta', acuerdo: 'ACUERDO', cierre: 'ACUERDO', revision: 'revisión' };
/** Con cuántos mensajes se deja de discutir y alguien decide. */
const ENOUGH = 4;
export const line = (p, n = 600) => `#${p.id} [${time(p.created_at)}] ${LABEL[p.kind] ? `${LABEL[p.kind]} · ` : ''}${p.who}${p.to_who ? ` a ${p.to_who}` : ''}${p.reply_to ? ` (sobre #${p.reply_to})` : ''}: ${clip(p.text.replace(/\s*\n\s*/g, ' / '), n)}`;

export function createBoard({ db, emit }) {
  const bells = new Set(); // quien está esperando una respuesta
  const list = (runId, after = 0) => db.all('SELECT * FROM board WHERE run_id=? AND id>? ORDER BY id', runId, after);
  /** El mensaje que abrió el hilo. */
  function rootOf(runId, id) {
    let p = id && db.get('SELECT * FROM board WHERE id=? AND run_id=?', id, runId);
    for (let n = 0; p?.reply_to && n < 50; n++) p = db.get('SELECT * FROM board WHERE id=? AND run_id=?', p.reply_to, runId) ?? { ...p, reply_to: null };
    return p || null;
  }
  const thread = (runId, root) => list(runId, root.id - 1).filter((p) => p.id === root.id || rootOf(runId, p.id)?.id === root.id);
  function post({ projectId, runId = null, taskId = null, author, who, kind = 'mensaje', text, to = null, replyTo = null }) {
    let body = clip(String(text ?? '').trim(), 2000), root = rootOf(runId, replyTo);
    if (!body) return null;
    // Discutir algo que ya estaba dicho abre un hilo nuevo.
    if (root && !root.open && OPENS.has(kind)) { body = `Sobre #${replyTo}: ${body}`; root = null; }
    const id = db.insert('board', { project_id: projectId, run_id: runId, task_id: taskId, author, who, kind: kind === 'aviso' ? 'mensaje' : kind, text: body, to_task: to?.id ?? null, to_who: to?.who ?? null,
      reply_to: root ? replyTo : null, open: !root && !!runId && OPENS.has(kind) && (kind !== 'propuesta' || !!to), // proponer a todas: quien calla, está de acuerdo
      created_at: Date.now() });
    // Una pregunta la cierra quien la recibe: contestarse a sí misma no cuenta.
    if (root?.open && SETTLES[root.kind]?.includes(kind) && (kind === 'acuerdo' || root.task_id !== taskId)) db.update('board', root.id, { open: false });
    for (const b of [...bells]) if (b.runId === runId) b.ring();
    emit({ type: 'changed', projectId });
    return id;
  }
  const open = (runId) => db.all('SELECT * FROM board WHERE run_id=? AND open=1 ORDER BY id', runId);
  /** Lo que espera una respuesta de esta tarea: le han escrito a ella y lo último del hilo no es suyo. */
  const debts = (runId, taskId) => open(runId).filter((root) => {
    const all = thread(runId, root), end = all.at(-1);
    return end.task_id !== taskId && (root.task_id === taskId || all.some((p) => p.to_task === taskId));
  });
  /** Lo acordado, lo que sigue abierto y lo último, para quien empieza: así no gasta una llamada en leerlo. */
  function digest(runId, max = 4000) {
    const all = list(runId), some = (title, ps, room) => {
      const out = [];
      for (const p of [...ps].reverse()) { const l = line(p, 400); if ((room -= l.length) < 0) break; out.unshift(l); }
      max -= out.join('\n').length;
      return out.length ? `${title}\n${out.join('\n')}` : '';
    };
    const firm = all.filter((p) => p.kind === 'acuerdo' || p.kind === 'cierre'), held = all.filter((p) => p.open), rest = all.filter((p) => !firm.includes(p) && !held.includes(p));
    return [some('Acordado (cúmplelo):', firm, max * 0.35), some('Sin resolver:', held, max * 0.25), some('Lo último:', rest, max)].filter(Boolean).join('\n');
  }
  /** Cada agente tiene su sitio: solo ve lo que no ha leído, y nunca lo suyo. */
  function seat({ projectId, runId, taskId, author, who, mates = () => [] }) {
    let last = list(runId).at(-1)?.id ?? 0, wrote = 0;
    const unread = () => { const p = list(runId, last); if (p.length) last = p.at(-1).id; return p.filter((x) => x.task_id !== taskId || x.author === 'system'); };
    const show = (ps) => ps.map((p) => line(p, 1200) + (p.to_task === taskId ? '  ← para ti' : '')).join('\n');
    const mine = () => debts(runId, taskId);
    return {
      wrote: () => wrote,
      debts: mine,
      show,
      author, news: unread,
      unread: () => show(unread()),
      /** Publica y devuelve lo que conviene saber: si no hay quien conteste, o si ya se ha hablado bastante. */
      write({ text, kind = 'aviso', to, replyTo }) {
        const team = mates(), name = String(to ?? '').trim().toLowerCase();
        let mate = name && team.find((m) => m.who.toLowerCase() === name);
        const root = rootOf(runId, replyTo);
        if (!mate && root) { const back = [...thread(runId, root)].reverse().find((p) => p.task_id && p.task_id !== taskId); mate = back && team.find((m) => m.id === back.task_id); }
        // Una duda sin destinatario, si solo hay otra trabajando, es para ella.
        if (!mate && !name && !root && ['pregunta', 'desacuerdo'].includes(kind) && team.length === 1) [mate] = team;
        const id = post({ projectId, runId, taskId, author, who, kind, text, to: mate, replyTo });
        wrote++;
        if (!id) return '';
        if (replyTo && !root) return ` No existe el mensaje #${replyTo}: ha quedado como mensaje suelto.`;
        const first = rootOf(runId, id);
        if (!first.open) return '';
        if (['pregunta', 'desacuerdo'].includes(first.kind) && !mate) return ` ${name ? `«${to}» no está trabajando ahora` : 'No va a nadie en concreto'}: no esperes respuesta. Decide tú lo más razonable y publícalo como «acuerdo» con responde_a ${first.id}.`;
        if (thread(runId, first).length >= ENOUGH) return ` Lleváis ${ENOUGH} mensajes con esto. Ya está bien de discutir: decide «${first.to_who ?? first.who}», con lo mejor de las dos propuestas, y lo publica como «acuerdo» con responde_a ${first.id}.`;
        return ` Es el mensaje #${id}. Te aviso cuando contesten: sigue con otra cosa.`;
      },
      /** Espera sin gastar: la llamada se queda abierta hasta que alguien escriba. */
      async read(seconds = 0) {
        const end = Date.now() + Math.min(120, Math.max(0, seconds)) * 1000;
        for (;;) {
          const p = unread(), left = end - Date.now();
          if (p.length || left <= 0) return show(p);
          await new Promise((ok) => {
            const b = { runId, ring: () => { clearTimeout(t); bells.delete(b); ok(); } }, t = setTimeout(b.ring, left);
            t.unref(); bells.add(b);
          });
        }
      },
    };
  }
  return { post, list, digest, seat, open, debts, thread: (runId, id) => { const r = rootOf(runId, id); return r ? thread(runId, r) : []; },
    /** Lo que se habló al planear pasa al trabajo que sale de ahí. */
    adopt: (projectId, runId) => db.db.prepare('UPDATE board SET run_id=? WHERE project_id=? AND run_id IS NULL').run(runId, projectId),
    clear: (projectId) => db.db.prepare('DELETE FROM board WHERE project_id=? AND run_id IS NULL').run(projectId),
    move: (from, to) => db.db.prepare('UPDATE board SET run_id=? WHERE run_id=?').run(to, from) };
}
