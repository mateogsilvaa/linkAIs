// Qué puede avanzar a la vez. Cada tarea que escribe dice qué archivos o carpetas son suyos.
export const SLOTS = 'abcde';
/** La parte fija de una ruta: «src/ui/*.css» ocupa «src/ui». */
const root = (z) => String(z).trim().replaceAll('\\', '/').replace(/^\.?\/+/, '').split(/[*?[{]/).map((s, i, a) => (i === 0 && a.length > 1 ? s.replace(/[^/]*$/, '') : s))[0].replace(/\/+$/, '').toLowerCase();
const zones = (t) => (t.files ?? []).filter((z) => String(z).trim()).map(root);
/** Dos tareas se pisan si comparten sitio. Sin zona no se sabe, así que cuenta como que sí. */
export function overlap(a, b) {
  const x = zones(a), y = zones(b);
  if (!x.length || !y.length) return true;
  return x.some((p) => y.some((q) => !p || !q || p === q || p.startsWith(`${q}/`) || q.startsWith(`${p}/`)));
}
/** true si `t` necesita, directamente o no, que `u` acabe antes. */
export function after(t, u, tasks, seen = new Set()) {
  return (t.depends_on ?? []).some((k) => {
    if (k === u.key) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    const d = tasks.find((x) => x.key === k);
    return !!d && after(d, u, tasks, seen);
  });
}
const writes = (t) => t.kind === 'write';
/** Las tareas con las que podría coincidir: escriben, no se esperan y no se pisan. */
export const beside = (t, tasks) => tasks.filter((u) => u.id !== t.id && writes(u) && u.status !== 'done' && !overlap(t, u) && !after(t, u, tasks) && !after(u, t, tasks));

/** Qué se puede empezar ya, con lo que hay en marcha. `slot` es la copia propia; null, la copia principal del trabajo. */
export function startable(tasks, going, max) {
  const done = new Set(tasks.filter((t) => t.status === 'done').map((t) => t.key));
  const running = tasks.filter((t) => going.has(t.id)), out = [];
  const busy = () => [...running, ...out.map((o) => o.task)];
  const slotOf = (t) => out.find((o) => o.task.id === t.id)?.slot ?? t.slot;
  const used = new Set(tasks.filter((t) => t.status !== 'done' && t.base_sha && t.slot).map((t) => t.slot));
  // Quien se quedó a medias en la copia principal acaba antes que nadie.
  const order = [...tasks].sort((a, b) => (b.base_sha && b.status !== 'done' ? 1 : 0) - (a.base_sha && a.status !== 'done' ? 1 : 0) || a.id - b.id);
  for (const t of order) {
    if (t.status === 'done' || going.has(t.id) || !t.depends_on.every((k) => done.has(k))) continue;
    const alone = busy().some((u) => writes(u) && !slotOf(u)); // alguien escribe en la copia principal
    if (alone) break;
    if (!writes(t)) { if (busy().filter((u) => !writes(u)).length < 3) out.push({ task: t, slot: null }); continue; }
    const half = !!t.base_sha;
    let slot = half ? t.slot ?? null : null;
    if (!half && max > 1 && beside(t, tasks).length) slot = [...SLOTS].find((s) => !used.has(s)) ?? null;
    if (!slot) { if (!busy().length) { out.push({ task: t, slot: null }); break; } continue; }
    // La IA local va aparte: no gasta cuota ni quita el turno a las otras. De una en una, que el ordenador no da para más.
    const free = t.provider === 'local';
    if (busy().filter((u) => writes(u) && (u.provider === 'local') === free).length >= (free ? 1 : max)) continue;
    // Si dos se pisan, va antes la que se planeó primero.
    if (tasks.some((u) => u.id !== t.id && writes(u) && u.status !== 'done' && overlap(t, u) && !after(u, t, tasks) && (busy().some((b) => b.id === u.id) || (u.id < t.id && !half)))) continue;
    used.add(slot); out.push({ task: t, slot });
  }
  return out;
}
