import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const MAX_FILE = 100 * 2 ** 20, MAX_FILES = 10;
// Solo se enseñan dentro de la página las fotos: cualquier otra cosa se descarga, para que nada subido pueda ejecutarse.
const PHOTOS = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const no = (code, m) => { throw Object.assign(new Error(m), { code }); };

/** Un nombre que Windows acepte y que no pueda salirse de su carpeta. */
export function cleanName(name) {
  const base = String(name ?? '').normalize('NFC').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>:"|?*`]/g, '').replace(/^[\s.]+|[\s.]+$/g, '');
  const ext = path.extname(base).slice(0, 12).trimEnd(), stem = base.slice(0, base.length - path.extname(base).length).slice(0, 90).trimEnd() || 'archivo';
  return `${/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem.split('.')[0]) ? '_' : ''}${stem}${ext}`;
}

/** Lo que la persona sube a cada proyecto. Vive fuera de su carpeta: no ensucia el proyecto ni entra en git. */
export function createFiles({ home, max = MAX_FILE }) {
  const dir = (projectId) => path.join(home, 'files', String(projectId));
  const ID = /^[0-9a-f-]{36}$/;
  const find = (projectId, id) => {
    if (typeof id !== 'string' || !ID.test(id)) return null;
    const at = path.join(dir(projectId), id);
    let name;
    try { name = fs.readdirSync(at).find((n) => n !== '.part'); } catch { return null; }
    if (!name) return null;
    const file = path.join(at, name);
    return { id, name, size: fs.statSync(file).size, path: file, ...(PHOTOS[path.extname(name).toLowerCase()] ? { photo: true } : {}) };
  };
  return {
    dir, find,
    /** Guarda lo que llega según llega, sin cargarlo entero en memoria. */
    async save(projectId, name, req) {
      if (Number(req.headers['content-length']) > max) no(413, `«${cleanName(name)}» pesa demasiado. El máximo son ${Math.round(max / 2 ** 20)} MB por archivo.`);
      const id = randomUUID(), at = path.join(dir(projectId), id), part = path.join(at, '.part');
      fs.mkdirSync(at, { recursive: true });
      const out = await fs.promises.open(part, 'wx');
      try {
        let size = 0;
        for await (const c of req) {
          if ((size += c.length) > max) no(413, `«${cleanName(name)}» pesa demasiado. El máximo son ${Math.round(max / 2 ** 20)} MB por archivo.`);
          await out.writeFile(c);
        }
        await out.close();
        fs.renameSync(part, path.join(at, cleanName(name)));
      } catch (e) { await out.close().catch(() => {}); fs.rmSync(at, { recursive: true, force: true }); throw e; }
      const { path: _, ...f } = find(projectId, id);
      return f;
    },
    /** Los que van con un mensaje, comprobados. */
    pick(projectId, ids) {
      if (ids === undefined || ids === null) return [];
      if (!Array.isArray(ids) || ids.length > MAX_FILES) no(400, `Puedes adjuntar hasta ${MAX_FILES} archivos en cada mensaje.`);
      return [...new Set(ids)].map((id) => { const f = find(projectId, id); if (!f) no(400, 'Uno de los archivos ya no está. Vuelve a adjuntarlo.'); const { path: _, ...rest } = f; return rest; });
    },
    remove(projectId, id) { if (find(projectId, id)) fs.rmSync(path.join(dir(projectId), id), { recursive: true, force: true }); },
    type: (name) => PHOTOS[path.extname(name).toLowerCase()],
  };
}
