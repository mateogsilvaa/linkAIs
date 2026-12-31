// Plataforma de prueba con IAs simuladas: no gasta cuota.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../src/server.js';
import { git } from '../src/git.js';
import { citedFiles } from '../src/providers/local.js';
import { discover, publicView, claudeConfig, codexConfig } from '../src/connections.js';

export const T = (o = {}) => ({ key: 't1', title: 'Crear a', instructions: 'crea a.txt', kind: 'write', provider: 'codex', model: 'cx', effort: 'low', subagents: false, needs_review: true, depends_on: [], connections: [], reason: 'x', ...o });
export const until = async (fn, what) => {
  // Por tiempo y con margen: con el ordenador ocupado, cada git puede tardar varios segundos.
  for (const end = Date.now() + 120_000; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); }
  assert.fail(`No llegó a: ${typeof what === 'function' ? await what() : what}`);
};

export async function setup(t, { tasks = [T()], pct = {}, local = {}, onWrite, approve = () => true, links = [], remember = [], check = '', opinion, goal, system, login, models, desktop = async () => null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-'));
  const calls = [];
  const fake = (id) => ({
    id,
    models: async () => (id === 'local' ? [] : id === 'codex' && models ? models : [{ id: id === 'codex' ? 'cx' : 'sonnet', isDefault: true, efforts: ['low', 'medium'] }]),
    login: (account) => ({ cmd: id, args: ['login'], env: { home: account.home } }),
    quota: async (account) => ({ plan: 'x', blocked: null, windows: [{ id: 'week', label: 'Semana', pct: pct[id] ?? 10, resetsAt: null }] }),
    run: async (o) => {
      calls.push({ id, ...o });
      const usage = { model: 'm', fresh: 100, cached: 5, output: 10 };
      const props = o.schema?.properties;
      if (props?.has_plan) return { json: { reply: 'Vale', has_plan: tasks.length > 0, remember, plan: { title: 'Plan', summary: 's', check, tasks } }, usage };
      if (props?.state) { const g = goal(calls, o); return { json: { reply: 'Miro', remember: [], state: g.state ?? 'sigue', plan: { title: g.tasks ? 'Vuelta' : '', summary: 's', tasks: g.tasks ?? [] } }, usage }; }
      if (props?.changed && opinion) return { json: opinion(calls.filter((c) => c.schema?.properties.changed).length), usage };
      if (props?.changed) return { json: { comment: 'Bien', changed: false, plan: { title: '', summary: '', tasks: [] } }, usage };
      if (props?.approved) { const ok = approve(calls); return { json: { approved: ok, summary: 'r', issues: ok ? [] : ['falta algo'] }, usage }; }
      if (onWrite) await onWrite(o, calls); else if (o.mode === 'write') fs.writeFileSync(path.join(o.cwd, `f${calls.length}.txt`), 'x');
      return { text: 'hecho', usage };
    },
  });
  const app = createApp({ home: path.join(root, 'home'), providers: { claude: fake('claude'), codex: fake('codex'), local: { ...fake('local'), ...local } }, pollMs: 40, connections: async () => links, remotePort: 0, system, login, desktop });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${app.server.address().port}`;
  t.after(async () => {
    app.orch.shutdown(); app.server.closeAllConnections(); app.server.close();
    await new Promise((r) => setTimeout(r, 100)); app.db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const api = async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    return d;
  };
  const dir = path.join(root, 'mi proyecto');
  const { id } = await api('POST', '/api/projects', { name: 'P', path: dir });
  const state = () => api('GET', `/api/projects/${id}`);
  const plan = async () => {
    await api('POST', `/api/projects/${id}/messages`, { text: 'haz algo' });
    await until(async () => !(await state()).chatting, 'chat terminado');
    return (await state()).runs[0];
  };
  const reach = (status) => until(async () => { const r = (await state()).runs[0]; return r?.status === status && r; }, async () => { const r = (await state()).runs[0]; return `${status}. Está en ${r?.status}: ${r?.error ?? 'sin error'}`; });
  return { api, dir, id, state, plan, reach, calls, base, pct, root, app };
}

