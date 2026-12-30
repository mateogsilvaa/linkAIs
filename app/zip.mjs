// npm run app:zip — prepara web/descargas/LinkAIs-windows.zip: el programa, su motor y Node, listo para extraer y abrir.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const work = path.join(root, 'app', 'target', 'descarga');
const dir = path.join(work, 'LinkAIs');
const out = path.join(root, 'web', 'descargas');
const exe = path.join(root, 'LinkAIs.exe');
if (!fs.existsSync(exe)) throw new Error('Falta LinkAIs.exe. Ejecuta antes: npm run app:build');

fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(path.join(dir, 'runtime'), { recursive: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ['LinkAIs.exe', 'WebView2Loader.dll', 'src', 'public', 'package.json', 'LICENSE']) {
  if (fs.existsSync(path.join(root, f))) fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true });
}
fs.copyFileSync(process.execPath, path.join(dir, 'runtime', 'node.exe'));
const lic = await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`);
if (!lic.ok) throw new Error('No he podido traer la licencia de Node');
fs.writeFileSync(path.join(dir, 'runtime', 'LICENSE-node.txt'), await lic.text());
fs.writeFileSync(path.join(dir, 'Abrir en el navegador.cmd'), ['@echo off', 'cd /d "%~dp0"',
  'start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:4317"', 'runtime\\node.exe src\\server.js', 'pause', ''].join('\r\n'));
fs.copyFileSync(path.join(root, 'docs', 'Que es LinkAIs.pdf'), path.join(work, 'Que es LinkAIs.pdf'));
fs.writeFileSync(path.join(dir, 'LEEME.txt'), ['LinkAIs', '', 'Todo está explicado, con los pasos para instalarlo, en "Que es LinkAIs.pdf".', '', '1. Extrae todo el ZIP en una carpeta tuya. No lo abras desde dentro del ZIP.',
  '2. Necesitas git, Claude Code y Codex CLI instalados y con tu sesión iniciada.', '3. Abre LinkAIs.exe.', '',
  'El programa no está firmado, así que Windows o tu antivirus pueden avisar.',
  'Si prefieres no usarlo, "Abrir en el navegador.cmd" abre lo mismo en tu navegador, sin LinkAIs.exe.', ''].join('\r\n'));

const zip = path.join(out, 'LinkAIs-windows.zip');
fs.rmSync(zip, { force: true });
execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', zip, '-C', work, 'Que es LinkAIs.pdf', 'LinkAIs'], { stdio: 'inherit' });
fs.rmSync(work, { recursive: true, force: true });
console.log(`Listo: ${zip}\n${Math.round(fs.statSync(zip).size / 1e6)} MB · SHA-256 ${createHash('sha256').update(fs.readFileSync(zip)).digest('hex')}`);
