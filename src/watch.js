import fs from 'node:fs';
import path from 'node:path';

// Lo que LinkAIs hace con cada paso de una IA que está trabajando: le pasa lo que le han escrito, le avisa si entra en la zona de otra,
// le evita lecturas enormes y, cuando quiere acabar, mira antes si debe una respuesta y si lo suyo está bien.
const BIG = 60_000, TEXT = /\.(m?[jt]sx?|cjs|py|rb|go|rs|java|kt|swift|c|h|cc|hpp|cpp|cs|php|sql|vue|svelte|astro|html|s?css|json|jsonl|csv|md|txt|log|xml|ya?ml|geojson)$/i;
const norm = (s) => s.replaceAll('\\', '/').replace(/^\.\//, '');
/** Los archivos que cambia un paso, con su ruta dentro de la copia. */
export function touched(m, cwd) {
  const i = m.tool_input ?? {}, list = [];
  if (/^(Edit|Write|MultiEdit)$/.test(m.tool_name) && i.file_path) list.push(i.file_path);
  const patch = typeof i === 'string' ? i : i.input ?? i.patch ?? i.command ?? '';
  for (const [, f] of String(patch).matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) list.push(f.trim());
  return list.map((f) => norm(path.isAbsolute(f) ? path.relative(cwd, f) : f)).filter((f) => f && !f.startsWith('../') && !path.isAbsolute(f));
}
const owns = (t, f) => (t.files ?? []).some((z) => { const r = norm(z).replace(/[*?[{].*$/, '').replace(/\/+$/, '').toLowerCase(); return r && (f.toLowerCase() === r || f.toLowerCase().startsWith(`${r}/`)); });

/** `mates()`: quién más escribe ahora. `warn(mate, file)`: avisa a la dueña de una zona. `check()`: null si lo suyo está bien, o lo que falta. */
export function createWatch({ cwd, seat, task, local, mates, warn, check }) {
  const told = new Set(), life = new AbortController();
  let steps = 0, nudged = false, asked = 0, rounds = 0, work = Promise.resolve();
  return {
    saved: 0, // caracteres de salida de comandos que no ha tenido que leer
    summary: null, // lo que dijo al acabar, antes de que se le pidiera nada más
    before({ tool_name, tool_input: i }) {
      if (tool_name !== 'Read' || !i?.file_path || i.limit || i.offset || !TEXT.test(i.file_path) || told.has(i.file_path)) return null;
      let size; try { size = fs.statSync(path.resolve(cwd, i.file_path)).size; } catch { return null; }
      if (size < BIG) return null;
      told.add(i.file_path);
      return `Ese archivo ocupa ${Math.round(size / 1024)} KB y lo volverías a leer en cada paso. Busca con Grep lo que necesitas y abre solo ese trozo con offset y limit${local ? ', o pide a la IA local que te lo resuma con «pedir»' : ''}. Si de verdad lo necesitas entero, repite la lectura.`;
    },
    step(m) {
      steps++;
      const out = [], team = mates();
      for (const f of touched(m, cwd)) {
        const mate = !owns(task, f) && team.find((t) => owns(t, f));
        if (!mate || told.has(f)) continue;
        told.add(f); warn(mate, f);
        out.push(`«${f}» es de la zona de ${mate.who}. Ya sabe que lo has tocado; dile en el tablón qué has cambiado y por qué.`);
      }
      const news = seat.unread();
      if (news) out.push(`Ha llegado al tablón. Si algo te afecta, tenlo en cuenta ya; si te preguntan, contesta; si no estás de acuerdo, dilo con una solución:\n${news}`);
      if (!nudged && !out.length && team.length && steps >= 12 && !seat.wrote()) { nudged = true; out.push(`Llevas ${steps} pasos sin decir nada en el tablón. Si has fijado nombres, formatos o funciones que usarán ${team.map((t) => t.who).join(' o ')}, cuéntalo ahora en una frase.`); }
      return out.join('\n\n');
    },
    async stop(m) {
      this.summary ??= m.last_assistant_message || null;
      const person = [], rest = [];
      for (const p of seat.news()) (p.author === 'user' ? person : rest).push(p);
      const debts = seat.debts();
      if ((debts.length && asked < 2) || person.length) {
        asked++;
        const seen = new Set([...person, ...rest].map((p) => p.id));
        return `Antes de acabar, cierra lo que tienes pendiente en el tablón${debts.length ? ` (${debts.map((d) => `#${d.id}`).join(', ')}). Contesta a cada uno con «escribir_tablon» y su número en responde_a. Si no estás de acuerdo, di por qué y propón otra solución; si ya lo estáis, publica el «acuerdo»` : ''}:\n${seat.show([...debts.filter((d) => !seen.has(d.id)), ...person, ...rest])}\nSi eso cambia tu trabajo, cámbialo. No repitas tu resumen: di solo lo nuevo.`;
      }
      if (rounds >= 4 || life.signal.aborted) return null;
      rounds++;
      const job = check(life.signal);
      work = job.catch(() => {});
      return job;
    },
    /** Cuando el agente ya no está: se corta lo que se estuviera comprobando y se espera a que suelte la copia. */
    close() { life.abort(new Error('El agente ha terminado')); return work; },
  };
}
