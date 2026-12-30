import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

// Dictado: el audio se convierte en texto en este ordenador con whisper.cpp. No sale de él ni se guarda.
const FILES = [
  { name: 'programa.zip', bytes: 9_168_428, sha: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b', url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip' },
  { name: 'modelo.bin', bytes: 190_085_487, sha: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb', url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q5_1.bin' },
];
const PARTS = /^(whisper-cli\.exe|whisper\.dll|ggml(-base|-cpu-[\w-]+)?\.dll)$/;
const RATE = 16_000;
export const MAX_SECONDS = 300;
const exec = promisify(execFile);

/** Segundos de un WAV de 16 kHz, mono y 16 bits, que es lo único que se acepta. */
export function seconds(wav) {
  if (wav.length < 46 || wav.toString('latin1', 0, 4) !== 'RIFF' || wav.toString('latin1', 8, 16) !== 'WAVEfmt ' || wav.toString('latin1', 36, 40) !== 'data'
    || wav.readUInt16LE(20) !== 1 || wav.readUInt16LE(22) !== 1 || wav.readUInt32LE(24) !== RATE || wav.readUInt16LE(34) !== 16) throw new Error('No entiendo ese audio.');
  return (wav.length - 44) / (RATE * 2);
}

export function createVoice({ home, emit = () => {}, files = FILES, run = exec, download = fetch, supported = process.platform === 'win32' && ['x64', 'arm64'].includes(process.arch) }) {
  const dir = path.join(home, 'voz'), exe = path.join(dir, 'whisper-cli.exe'), model = path.join(dir, 'modelo.bin');
  const total = files.reduce((a, f) => a + f.bytes, 0);
  let busy = null, done = 0, error = null, line = Promise.resolve();
  const ready = () => fs.existsSync(exe) && fs.existsSync(model);
  const status = () => ({ supported, state: busy ? 'loading' : ready() ? 'ready' : 'missing', part: done / total, mb: Math.round(total / 1e6), error });

  async function fetchFile(f, to) {
    const r = await download(f.url, { signal: AbortSignal.timeout(1_800_000) });
    if (!r.ok) throw new Error(`La descarga ha fallado (${r.status}).`);
    const hash = createHash('sha256'), out = fs.createWriteStream(to);
    let told = 0;
    try {
      for await (const part of r.body) {
        hash.update(part); done += part.length;
        if (!out.write(part)) await new Promise((ok, no) => { out.once('drain', ok); out.once('error', no); });
        if (Date.now() - told > 500) { told = Date.now(); emit({ type: 'voice', ...status() }); }
      }
    } finally { await new Promise((ok) => out.end(ok)); }
    if (hash.digest('hex') !== f.sha) throw new Error('El archivo descargado no es el esperado, así que no lo he usado.');
  }
  async function install() {
    const tmp = path.join(home, `voz-${randomUUID()}`);
    try {
      fs.mkdirSync(path.join(tmp, 'zip'), { recursive: true });
      for (const f of files) await fetchFile(f, path.join(tmp, f.name));
      await run(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', path.join(tmp, 'programa.zip'), '-C', path.join(tmp, 'zip')], { windowsHide: true });
      // Solo lo que hace falta para transcribir.
      fs.mkdirSync(dir, { recursive: true });
      for (const n of fs.readdirSync(path.join(tmp, 'zip', 'Release'))) if (PARTS.test(n)) fs.copyFileSync(path.join(tmp, 'zip', 'Release', n), path.join(dir, n));
      fs.renameSync(path.join(tmp, 'modelo.bin'), model);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }

  async function write(wav, { lang = 'es', words = [] } = {}) {
    const secs = seconds(wav);
    if (secs < 0.4) return '';
    if (secs > MAX_SECONDS + 5) throw new Error('El audio es demasiado largo. Díctalo por partes.');
    const file = path.join(home, `voz-${randomUUID()}.wav`);
    // El modelo mira ventanas de 30 s: en un audio corto basta con la parte que ocupa.
    const need = Math.ceil(secs * 50) + 128;
    const terms = [...new Set([...words, 'React', 'TypeScript', 'JavaScript', 'CSS', 'HTML', 'Python', 'Node', 'API', 'commit', 'push', 'GitHub', 'Supabase', 'Claude', 'Codex', 'LinkAIs'])].join(', ');
    const hint = lang === 'es' ? `Mensaje sobre un proyecto de software. Términos: ${terms}.` : `Message about a software project. Terms: ${terms}.`;
    try {
      fs.writeFileSync(file, wav);
      const { stdout } = await run(exe, ['-m', model, '-f', file, '-l', lang, '-t', '8', '-np', '-nt', '-sns', '--prompt', hint, '-ac', String(need < 1400 ? Math.max(512, need) : 0)],
        { cwd: dir, windowsHide: true, encoding: 'utf8', timeout: 60_000 + secs * 4000, maxBuffer: 4e6 });
      const text = stdout.replace(/\s+/g, ' ').trim();
      return /[\p{L}\p{N}]{2}/u.test(text) ? text : '';
    } catch (e) {
      throw new Error(e.killed ? 'La transcripción tarda demasiado: puede que el ordenador esté ocupado.' : 'No he podido transcribir el audio.', { cause: e });
    } finally { fs.rmSync(file, { force: true }); }
  }

  return {
    status,
    install() {
      if (!supported) throw new Error('El dictado solo está disponible en Windows.');
      if (busy || ready()) return status();
      done = 0; error = null;
      busy = install().catch((e) => { error = e.message; }).finally(() => { busy = null; emit({ type: 'voice', ...status() }); });
      return status();
    },
    /** De uno en uno: dos a la vez irían más lentos que en fila. */
    transcribe(wav, opts) {
      if (!ready()) throw new Error('Activa antes el dictado en tu ordenador.');
      const job = line.then(() => write(wav, opts));
      line = job.catch(() => {});
      return job;
    },
    settled: () => busy,
  };
}
