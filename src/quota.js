const FRESH = 60_000;
const USABLE = 15 * 60_000;

/** Lee y recuerda la cuota de cada IA, y decide si se puede usar. */
export function createQuota({ db, providers, now = Date.now }) {
  const cache = {};
  const pending = {};
  async function read(id, maxAge = FRESH) {
    const c = cache[id];
    if (c?.data && now() - c.at < maxAge) return c;
    pending[id] ??= providers[id].quota()
      .then((data) => { cache[id] = { data, at: now(), error: null }; }, (e) => { cache[id] = { ...cache[id], error: e.message }; })
      .finally(() => { delete pending[id]; });
    await pending[id];
    return cache[id];
  }
  /** null si se puede usar; si no, el motivo. */
  async function blockedReason(id, project, maxAge) {
    if (id === 'local') return null;
    const name = id === 'claude' ? 'Claude' : 'Codex';
    const c = await read(id, maxAge);
    // Sin una lectura reciente no se puede garantizar el tope, así que no se gasta.
    if (!c.data || now() - c.at > USABLE) return `No puedo leer la cuota de ${name}: ${c.error}`;
    if (c.data.blocked) return `${name}: ${c.data.blocked}`;
    const lim = db.limits()[id];
    for (const w of c.data.windows) {
      const expired = w.resetsAt && w.resetsAt < now();
      if (!expired && w.pct >= lim[w.id]) return `${name} ha llegado a tu tope (${Math.round(w.pct)} % de ${lim[w.id]} %, ${w.label.toLowerCase()})`;
    }
    const cap = project?.settings.weeklyTokens?.[id];
    if (cap && db.weekTokens(project.id, id) >= cap) return `${name} ha llegado al tope semanal de este proyecto`;
    return null;
  }
  return {
    blockedReason,
    async snapshot(maxAge) {
      const ids = ['claude', 'codex'];
      await Promise.all(ids.map((id) => read(id, maxAge)));
      const lim = db.limits();
      return Object.fromEntries(ids.map((id) => [id, { ...cache[id].data, error: cache[id].error, at: cache[id].at, limits: lim[id] }]));
    },
  };
}
