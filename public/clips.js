// Adjuntar archivos: elegirlos, soltarlos o pegarlos. Se suben al momento y se mandan con el mensaje.
import { h, morphKids } from './dom.js';

const icon = (name) => h('i-con', { name });
export const MAX_FILES = 10;
const MAX = 100 * 2 ** 20;
export const weight = (n) => (n < 2 ** 20 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 2 ** 20).toFixed(1).replace('.', ',')} MB`);
export const fileUrl = (projectId, f) => `/api/projects/${projectId}/files/${f.id}`;
const kind = (name) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toUpperCase();

/** Lo que lleva un mensaje ya enviado. */
export const sentFiles = (projectId, files, off) => files?.length ? h('div', { class: 'files' }, files.map((f) => f.photo && !off
  ? h('a', { class: 'photo', key: f.id, href: fileUrl(projectId, f), target: '_blank', rel: 'noopener', title: f.name }, h('img', { src: fileUrl(projectId, f), alt: f.name, loading: 'lazy' }))
  : h('a', { class: 'file', key: f.id, href: off ? null : fileUrl(projectId, f), download: f.name, title: f.name }, h('i', {}, kind(f.name) || icon('clip')), h('span', {}, h('b', {}, f.name), h('small', {}, weight(f.size)))))) : null;

/** El iPhone hace las fotos en HEIC y las IAs no saben abrirlo: se pasan a JPG si el navegador puede. */
async function readable(file) {
  if (!/\.hei[cf]$/i.test(file.name) && !/hei[cf]/.test(file.type)) return file;
  try {
    const img = await createImageBitmap(file), c = h('canvas', { width: img.width, height: img.height });
    c.getContext('2d').drawImage(img, 0, 0);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

export function createClips({ S, api, toast, store, render }) {
  const lists = new Map(); // proyecto -> archivos del mensaje que estás escribiendo
  const list = (id = S.id) => { if (!lists.has(id)) lists.set(id, (store.get('clips', {})[id] ?? []).map((f) => ({ ...f, state: 'ok' }))); return lists.get(id); };
  const keep = (id) => { const all = store.get('clips', {}), ok = list(id).filter((f) => f.state === 'ok').map(({ id: i, name, size, photo }) => ({ id: i, name, size, photo })); if (ok.length) all[id] = ok; else delete all[id]; store.set('clips', all); };
  const put = (id, files) => { lists.set(id, files); keep(id); render(); };

  function upload(id, c) {
    c.state = 'up'; c.pct = 0;
    const x = c.xhr = new XMLHttpRequest();
    x.open('POST', `/api/projects/${id}/files?name=${encodeURIComponent(c.file.name)}`);
    x.setRequestHeader('content-type', 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) { c.pct = e.loaded / e.total * 100; draw(); } };
    x.onload = () => {
      let d = {};
      try { d = JSON.parse(x.responseText); } catch { /* sin respuesta */ }
      if (x.status !== 200 || !d.id) return failed(d.error ?? 'No se ha podido subir.');
      Object.assign(c, d, { state: 'ok', file: null, xhr: null });
      if (!list(id).includes(c)) return void api('POST', `/api/projects/${id}/files/remove`, { file: c.id }).catch(() => {});
      keep(id); render();
    };
    const failed = (m) => { c.state = 'bad'; c.xhr = null; toast(`${c.name}: ${m}`, { bad: true }); render(); };
    x.onerror = () => failed('no hay conexión con tu ordenador. Reinténtalo con la flecha.');
    x.send(c.file);
  }
  async function add(files) {
    const id = S.id;
    if (!id) return toast('Abre antes un proyecto.', { bad: true });
    for (const raw of files) {
      if (list(id).length >= MAX_FILES) { toast(`Puedes adjuntar hasta ${MAX_FILES} archivos en cada mensaje.`, { bad: true }); break; }
      if (raw.size > MAX) { toast(`«${raw.name}» pesa demasiado. El máximo son 100 MB por archivo.`, { bad: true }); continue; }
      const c = { key: crypto.randomUUID?.() ?? String(Math.random()), name: raw.name, size: raw.size, state: 'up', pct: 0, file: raw };
      list(id).push(c); render();
      c.file = await readable(raw); c.name = c.file.name; c.size = c.file.size;
      if (list(id).includes(c)) upload(id, c);
    }
  }
  function drop(id, c) {
    c.xhr?.abort();
    put(id, list(id).filter((x) => x !== c));
    if (c.state === 'ok') api('POST', `/api/projects/${id}/files/remove`, { file: c.id }).catch(() => {});
    document.getElementById('msg').focus({ preventScroll: true });
  }
  const picker = h('input', { type: 'file', multiple: true, hidden: true, id: 'picker', 'aria-hidden': 'true', tabindex: '-1', onchange: () => { const f = [...picker.files]; picker.value = ''; void add(f); } });
  const row = h('div', { id: 'clips', role: 'list', 'aria-label': 'Archivos adjuntos', hidden: true });
  function draw() {
    const id = S.id, all = id ? list(id) : [];
    row.hidden = !all.length;
    morphKids(row, all.map((c) => h('div', { class: `clip is-${c.state}`, role: 'listitem', key: c.key ?? c.id, style: { '--pct': `${c.state === 'up' ? c.pct : 100}%` } },
      c.photo ? h('img', { src: fileUrl(id, c), alt: '' }) : h('i', {}, kind(c.name) || icon('clip')),
      h('span', {}, h('b', { title: c.name }, c.name), h('small', {}, c.state === 'up' ? `Subiendo, ${Math.round(c.pct)} %` : c.state === 'bad' ? 'No se ha subido' : weight(c.size))),
      c.state === 'bad' && h('button', { type: 'button', class: 'round small', 'aria-label': `Reintentar ${c.name}`, title: 'Reintentar', onclick: () => { upload(id, c); render(); } }, icon('refresh')),
      h('button', { type: 'button', class: 'round small', 'aria-label': `Quitar ${c.name}`, title: 'Quitar', onclick: () => drop(id, c) }, icon('close')))));
  }
  /** Soltar encima de la ventana y pegar en la caja. */
  function listen(msg) {
    const has = (e) => [...e.dataTransfer?.types ?? []].includes('Files');
    let deep = 0;
    const over = (on) => document.body.classList.toggle('dropping', on);
    addEventListener('dragenter', (e) => { if (!has(e)) return; e.preventDefault(); deep++; over(!!S.id); });
    addEventListener('dragover', (e) => { if (has(e)) e.preventDefault(); });
    addEventListener('dragleave', (e) => { if (has(e) && --deep <= 0) { deep = 0; over(false); } });
    addEventListener('drop', (e) => {
      if (!has(e)) return;
      e.preventDefault(); deep = 0; over(false);
      const items = [...e.dataTransfer.items].filter((i) => i.kind === 'file'), dirs = items.filter((i) => i.webkitGetAsEntry?.()?.isDirectory).length;
      const files = items.filter((i) => !i.webkitGetAsEntry?.()?.isDirectory).map((i) => i.getAsFile()).filter(Boolean);
      if (dirs) toast('Las carpetas no se pueden adjuntar. Suelta los archivos o un ZIP.', { bad: true });
      if (files.length) void add(files);
    });
    msg.addEventListener('paste', (e) => {
      const files = [...e.clipboardData?.files ?? []];
      // Al copiar de Word o Excel llega también una foto del texto: manda el texto.
      if (files.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); void add(files); }
    });
  }
  return {
    row, picker, draw, listen, add, open: () => picker.click(),
    ready: () => list().filter((c) => c.state === 'ok').map(({ id, name, size, photo }) => ({ id, name, size, photo })),
    busy: () => list().some((c) => c.state === 'up'), failed: () => list().some((c) => c.state === 'bad'), count: () => (S.id ? list().length : 0),
    clear: (id = S.id) => put(id, []),
    back: (id, files) => { if (files?.length) put(id, [...files.map((f) => ({ ...f, state: 'ok' })), ...list(id)].slice(0, MAX_FILES)); },
  };
}
