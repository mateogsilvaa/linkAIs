// La mascota: tras 5 horas con LinkAIs delante sale un huevo, y del huevo, una de siete.
export const KINDS = ['linko', 'miso', 'nimbo', 'chispa', 'bu', 'brasa', 'tinta'];
export const EGG_AT = 5 * 3600;

export function createPet(db, { now = Date.now, pick = Math.random } = {}) {
  const read = () => db.kv('pet') ?? { seconds: 0, last: 0, kind: null };
  const view = (p) => ({ kind: p.kind, stage: p.kind ? 'pet' : p.seconds >= EGG_AT ? 'egg' : 'none', hidden: !!p.hidden, name: p.name ?? null });
  return {
    /** Cada pantalla visible avisa cada 30 s. Se cuenta el tiempo real: dos abiertas no suman el doble. */
    beat({ hatch, hidden, name } = {}) {
      const p = read(), t = now(), gap = (t - p.last) / 1000;
      if (gap > 0 && gap <= 90) p.seconds += gap;
      p.last = t;
      if (hatch === true && !p.kind && p.seconds >= EGG_AT) p.kind = KINDS[Math.floor(pick() * KINDS.length)];
      if (typeof hidden === 'boolean') p.hidden = hidden;
      if (typeof name === 'string' && p.kind) p.name = name.replace(/\s+/g, ' ').trim().slice(0, 16) || null;
      db.setKv('pet', p);
      return view(p);
    },
  };
}
