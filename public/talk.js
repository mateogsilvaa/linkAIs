// Hablar: dictar con el micrófono, elegir quién contesta y conectar la IA local.
import { h, morphKids } from './dom.js';
import { AWAY } from './phone.js';

const icon = (name) => h('i-con', { name });
const RATE = 16_000, MAX = 300;

/** Lo grabado, en el formato que entiende el ordenador: WAV mono de 16 kHz. */
async function toWav(blob) {
  const ctx = new AudioContext();
  let audio;
  try { audio = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { ctx.close(); }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * RATE)), RATE), src = off.createBufferSource();
  src.buffer = audio; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const peak = pcm.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2)), str = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  // Quien habla bajito también se entiende: se sube el volumen sin pasarse.
  const gain = Math.min(8, 0.9 / Math.max(peak, 0.01));
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i] * gain)) * 32767, true);
  return { wav: v.buffer, quiet: peak < 0.012 };
}

export function createTalk({ S, api, toast, dialog, closeDialog, insert, render, loadLocal }) {
  /* Dictado */
  let rec = null, state = 'idle'; // idle, asking, on, writing
  const button = () => document.getElementById('mic');
  const lang = () => navigator.language?.slice(0, 2) || 'es';
  const loadVoice = async () => { try { S.voice = await api('GET', '/api/voice'); } catch { /* sin conexión */ } draw(); render(); };

  async function write(wav, projectId) {
    state = 'writing'; render();
    try {
      let r;
      try { r = await fetch(`/api/projects/${projectId}/voice?lang=${lang()}`, { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav, signal: AbortSignal.timeout(300_000) }); if (AWAY && r.status >= 500) throw new Error(); } catch { throw new Error('No he podido enviar el audio a tu ordenador.'); }
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      if (d.text) insert(projectId, d.text); else toast('No he entendido nada. Prueba a hablar más cerca del micrófono.', { bad: true });
    } catch (e) { toast(e.message, { bad: true, action: 'Reintentar', run: () => write(wav, projectId) }); } finally { state = 'idle'; render(); }
  }
  async function start() {
    if (S.offline) return toast('Para dictar hace falta conexión con tu ordenador. Puedes usar el micrófono del teclado.', { bad: true });
    if (S.voice?.state !== 'ready') return openVoice();
    if (!navigator.mediaDevices || !window.MediaRecorder) return toast('Este navegador no deja usar el micrófono.', { bad: true });
    state = 'asking'; render();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) {
      state = 'idle'; render();
      return toast(e.name === 'NotFoundError' ? 'No encuentro ningún micrófono.' : e.name === 'NotAllowedError' ? `LinkAIs no tiene permiso para usar el micrófono. Actívalo en los ajustes ${AWAY ? 'del móvil' : 'de Windows, en Privacidad'}.` : 'No he podido abrir el micrófono. Puede que lo esté usando otro programa.', { bad: true });
    }
    const parts = [], projectId = S.id, m = new MediaRecorder(stream), ctx = new AudioContext(), ear = ctx.createAnalyser(), wave = new Uint8Array(ear.fftSize = 512);
    ctx.createMediaStreamSource(stream).connect(ear);
    m.ondataavailable = (e) => e.data.size && parts.push(e.data);
    m.onstop = async () => {
      clearInterval(rec.timer); stream.getTracks().forEach((t) => t.stop()); ctx.close();
      const { keep, since } = rec; rec = null; button()?.style.removeProperty('--lvl');
      if (!keep || Date.now() - since < 500) { state = 'idle'; return render(); }
      state = 'writing'; render();
      let sound;
      try { sound = await toWav(new Blob(parts, { type: m.mimeType })); } catch { state = 'idle'; render(); return toast('No he podido leer la grabación. Vuelve a intentarlo.', { bad: true }); }
      if (sound.quiet) { state = 'idle'; render(); return toast('No te he oído. Comprueba qué micrófono está activo.', { bad: true }); }
      await write(sound.wav, projectId);
    };
    // Si el sistema quita el micrófono (una llamada, por ejemplo), se aprovecha lo dicho hasta ahí.
    stream.getTracks()[0].onended = () => stop(true);
    m.start(1000);
    rec = { m, since: Date.now(), keep: true, timer: setInterval(() => {
      ear.getByteTimeDomainData(wave);
      const loud = Math.sqrt(wave.reduce((a, x) => a + (x - 128) ** 2, 0) / wave.length) / 128;
      button()?.style.setProperty('--lvl', Math.min(1, loud * 4).toFixed(2));
      if (Date.now() - rec.since > MAX * 1000) stop(true);
    }, 70) };
    state = 'on'; render();
  }
  function stop(keep) { if (rec && rec.m.state !== 'inactive') { rec.keep = keep; rec.m.stop(); } }
  const mic = () => (state === 'on' ? stop(true) : state === 'idle' && start());

  /* Ventanas que se actualizan solas mientras están abiertas */
  let box = null, view = null, timer;
  const draw = () => { if (box?.isConnected) morphKids(box, view().flat().filter(Boolean)); };
  function open(v, tick, every) {
    clearInterval(timer);
    view = v; box = h('div', { class: 'phone', 'data-static': true });
    dialog('', box); draw();
    if (tick) { tick(); timer = setInterval(() => { if (!box.isConnected || !document.getElementById('dlg').open) return clearInterval(timer); tick(); }, every); }
  }
  const steps = (...items) => h('ol', { class: 'howto', key: 'how' }, items.map((x) => h('li', {}, h('span', {}, x))));
  const main = (label, ic, onclick, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, key: label, onclick }, ic && icon(ic), h('span', {}, label));

  function openVoice() {
    open(() => {
      const v = S.voice, pct = Math.min(99, Math.round((v?.part ?? 0) * 100));
      if (v && !v.supported) return [h('h2', { key: 't' }, 'Hablar en vez de escribir'), h('p', { key: 'p' }, 'De momento solo funciona con LinkAIs en Windows.'), h('div', { class: 'btns', key: 'b' }, main('Entendido', null, closeDialog))];
      if (v?.state === 'ready') return [h('h2', { key: 't' }, 'Ya puedes hablar'), h('p', { key: 'p' }, 'Pulsa el micrófono, di lo que quieras y vuelve a pulsarlo. El texto aparece en la caja y lo revisas antes de enviarlo. En el móvil funciona igual.'), h('div', { class: 'btns', key: 'b' }, main('Empezar a hablar', 'mic', () => { closeDialog(); start(); }))];
      return [h('h2', { key: 't' }, 'Hablar en vez de escribir'),
        h('p', { key: 'p' }, 'Tu voz se convierte en texto en tu ordenador, también cuando hablas desde el móvil. No se envía a ninguna empresa ni se guarda.'),
        v?.state === 'loading' ? h('div', { class: 'work', key: 'w' }, h('div', {}, h('span', {}, 'Descargando…'), h('b', {}, `${pct} %`)), h('div', { class: 'loading', role: 'progressbar', 'aria-label': 'Descarga', 'aria-valuenow': pct }, h('i', { style: { '--v': pct } })), h('small', {}, 'Puedes cerrar esta ventana: sigue sola.'))
          : AWAY ? steps('En tu ordenador, abre LinkAIs.', 'Pulsa el micrófono de la caja de texto y actívalo.', 'Vuelve aquí y habla.')
            : h('p', { class: 'mute', key: 'm' }, `Se descarga una sola vez: ${v?.mb ?? 199} MB. Es whisper.cpp, un programa libre, desde sus páginas oficiales en GitHub y Hugging Face.`),
        v?.error && h('p', { class: 'bad', key: 'e', role: 'alert' }, v.error),
        h('div', { class: 'btns', key: 'b' }, !AWAY && v?.state !== 'loading' && main('Descargar y activar', 'mic', async () => { try { S.voice = await api('POST', '/api/voice/install'); draw(); } catch (e) { toast(e.message, { bad: true }); } }), main(v?.state === 'loading' ? 'Cerrar' : 'Ahora no', null, closeDialog, 'quiet'))];
    }, loadVoice, 2500);
  }

  /* IA local: se detecta sola y se puede elegir qué modelo hace cada cosa */
  const size = (b) => (b ? ` · ${(b / 1e9).toLocaleString('es', { maximumFractionDigits: 1 })} GB` : '');
  async function pick(role, id) {
    const now = Object.fromEntries(S.local.roles.filter((r) => r.picked).map((r) => [r.id, r.model]));
    try { S.local = await api('PUT', '/api/local', { ...now, [role]: id }); draw(); render(); } catch (e) { toast(e.message, { bad: true }); }
  }
  function openLocal() {
    open(() => {
      const L = S.local, lm = L?.apps?.find((a) => a.id === 'lmstudio'), chat = L?.models?.filter((m) => !m.embed) ?? [], any = chat.length > 0;
      const app = (a) => h('li', { key: a.id }, h('span', {}, h('b', {}, a.name), h('small', { class: a.locked ? 'bad' : '' }, a.locked ? 'Pide una clave' : !a.running ? 'Sin conexión' : a.n ? `${a.n} ${a.n === 1 ? 'modelo' : 'modelos'}` : 'Sin modelos')), h('span', { class: `lamp local ${a.running && a.n ? 'on' : ''}` }, icon(a.running && a.n ? 'check' : 'link')));
      return [h('h2', { key: 't' }, any ? 'Tu IA local' : 'Conecta una IA local'),
        h('p', { key: 'p' }, any ? 'Funciona en tu ordenador, gratis y sin gastar cuota. Puedes hablar con ella o pedirle que prepare contexto para Claude y Codex.' : 'LinkAIs usa los modelos que tengas en LM Studio o en Ollama. Los detecta solo: deja esta ventana abierta mientras lo preparas.'),
        h('ul', { class: 'mem apps', key: 'apps' }, (L?.apps ?? []).map(app)),
        lm?.locked && h('p', { class: 'bad', key: 'lock' }, 'LM Studio pide una clave. Quítala en Developer, Server Settings, «Require Authentication».'),
        lm && !lm.locked && !lm.n && h('div', { key: 'lm' }, h('h3', {}, 'Conectar LM Studio'), lm.running ? steps('LM Studio ya está conectado, pero no tiene modelos.', 'Descarga uno en su buscador. Con 16 GB de memoria va bien uno de 4 a 6 GB.') : steps('Abre LM Studio y descarga un modelo, si aún no tienes ninguno.', 'Ve a la pestaña Developer.', 'Activa «Start server».')),
        any && L.roles.map((r) => { const list = (L.models ?? []).filter((m) => m.embed === (r.id === 'embed')); return h('label', { class: 'field', key: r.id }, h('span', {}, r.title), h('small', {}, r.does), list.length ? h('select', { id: `lr-${r.id}`, onchange: (e) => pick(r.id, e.target.value) }, h('option', { value: '', selected: !r.picked, key: 'auto' }, `Automático (${r.model})`), list.map((m) => h('option', { value: m.id, key: m.app + m.id, selected: r.picked && m.id === r.model }, `${m.name} · ${m.app === 'ollama' ? 'Ollama' : 'LM Studio'}${size(m.bytes)}`))) : h('small', {}, 'Opcional. Necesita un modelo de tipo «embedding», por ejemplo qwen3-embedding.')); }),
        h('div', { class: 'btns', key: 'b' }, main(any ? 'Listo' : 'Cerrar', any ? 'check' : null, closeDialog, any ? '' : 'quiet'))];
    }, async () => { if (document.activeElement?.matches('#dlg select')) return; await loadLocal(); draw(); }, 3000);
  }

  return { mic, cancel: () => stop(false), state: () => state, since: () => rec?.since, active: () => state !== 'idle', loadVoice, openVoice, openLocal, voice: (v) => { S.voice = v; draw(); render(); } };
}
