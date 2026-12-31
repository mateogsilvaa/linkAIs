import { MAIN, PAID } from './accounts.js';

const FRESH = 60_000;
const USABLE = 15 * 60_000;
const NAMES = { claude: 'Claude', codex: 'Codex' };

/** Lee y recuerda la cuota de cada cuenta, y decide si se puede usar. */
export function createQuota({ db, providers, accounts, now = Date.now }) {
  const cache = {};
  const pending = {};
  const keyOf = (a) => `${a.provider}:${a.id}`;
  async function read(a, maxAge = FRESH) {
    const key = keyOf(a), c = cache[key];
    if (c?.data && now() - c.at < maxAge) return c;
    pending[key] ??= providers[a.provider].quota(a)
      .then((data) => { cache[key] = { data, at: now(), error: null }; }, (e) => { cache[key] = { ...cache[key], error: e.message }; })
      .finally(() => { delete pending[key]; });
    await pending[key];
    return cache[key];
  }
  /** null si se puede usar; si no, el motivo. */
  async function blockedReason(id, project, maxAge) {
    if (id === 'local') return null;
    let a;
    try { a = accounts.of(project, id); } catch (e) { return e.message; }
    const name = a.id === MAIN ? NAMES[id] : `${NAMES[id]} (${a.name})`;
    const lim = db.limits()[id];
    const c = await read(a, maxAge);
    // Sin una lectura reciente no se puede garantizar el tope, así que no se gasta.
    if (!c.data || now() - c.at > USABLE) return `No puedo leer la cuota de ${name}: ${String(c.error ?? 'no contesta').replace(/\.$/, '')}`;
    if (c.data.blocked) return `${name}: ${c.data.blocked}`;
    for (const w of c.data.windows) {
      if (lim[w.id] <= 0) return `Tienes el tope de ${NAMES[id]} en 0 %, así que LinkAIs no lo usa. Súbelo en Consumo`;
      const expired = w.resetsAt && w.resetsAt < now();
      if (!expired && w.pct >= lim[w.id]) return `${name} ha llegado a tu tope (${Math.round(w.pct)} % de ${lim[w.id]} %, ${w.label.toLowerCase()})`;
    }
    const cap = project?.settings.weeklyTokens?.[id];
    if (cap && db.weekTokens(project.id, id) >= cap) return `${name} ha llegado al tope semanal de este proyecto`;
    return null;
  }
  /** Lo que queda hasta tus topes, en puntos, para que el reparto lo tenga en cuenta. */
  async function room(id, project) {
    if (id === 'local') return null;
    try {
      const c = await read(accounts.of(project, id)), lim = db.limits()[id];
      const ws = (c?.data?.windows ?? []).filter((w) => lim[w.id] != null).map((w) => ({ label: w.label.toLowerCase(), left: Math.max(0, Math.round(lim[w.id] - (w.resetsAt && w.resetsAt < now() ? 0 : w.pct))) }));
      return ws.length ? { left: Math.min(...ws.map((w) => w.left)), text: `margen hasta su tope: ${ws.map((w) => `${w.left} puntos (${w.label})`).join(', ')}` } : null;
    } catch { return null; }
  }
  return {
    blockedReason,
    room,
    forget: (a) => { delete cache[keyOf(a)]; },
    /** Todas las cuentas. Las que no usa este proyecto se leen con menos frecuencia: cada lectura abre un programa. */
    async snapshot(maxAge, project) {
      const lim = db.limits();
      return Object.fromEntries(await Promise.all(PAID.map(async (id) => {
        let mine = null;
        try { mine = accounts.of(project, id).id; } catch { /* se avisa en Ajustes */ }
        const all = await Promise.all(accounts.list(id).map(async (a) => {
          await read(a, maxAge ?? (a.id === mine ? FRESH : 5 * FRESH));
          const c = cache[keyOf(a)] ?? {};
          return { id: a.id, name: a.name, opening: accounts.opening(id, a.id), ...c.data, error: c.error ?? null, at: c.at };
        }));
        const used = all.find((a) => a.id === mine);
        return [id, { ...(used ?? { error: 'La cuenta elegida ya no existe.' }), limits: lim[id], accounts: all }];
      })));
    },
  };
}
