// npm run app:zip — prepara en web/descargas el instalador de Windows, el ZIP sin instalar y el paquete de Mac y Linux.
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
fs.mkdirSync(path.join(dir, 'bin'));
fs.writeFileSync(path.join(dir, 'bin', 'linkais.cmd'), '@"%~dp0..\\runtime\\node.exe" "%~dp0..\\src\\cli.js" %*\r\n');
fs.copyFileSync(path.join(root, 'docs', 'Que es LinkAIs.pdf'), path.join(work, 'Que es LinkAIs.pdf'));
fs.writeFileSync(path.join(dir, 'LEEME.txt'), ['LinkAIs', '', 'Todo está explicado, con los pasos para instalarlo, en "Que es LinkAIs.pdf".', '', '1. Extrae todo el ZIP en una carpeta tuya. No lo abras desde dentro del ZIP.',
  '2. Necesitas git, Claude Code y Codex CLI instalados y con tu sesión iniciada.', '3. Abre LinkAIs.exe.', '',
  'El programa no está firmado, así que Windows o tu antivirus pueden avisar.',
  'Si prefieres no usarlo, "Abrir en el navegador.cmd" abre lo mismo en tu navegador, sin LinkAIs.exe.', ''].join('\r\n'));

const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version;
const sum = (file) => {
  const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  fs.writeFileSync(`${file}.sha256`, `${hash}  ${path.basename(file)}\n`);
  console.log(`Listo: ${file}\n${Math.round(fs.statSync(file).size / 1e5) / 10} MB · SHA-256 ${hash}`);
};
const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');

const zip = path.join(out, 'LinkAIs-windows.zip');
fs.rmSync(zip, { force: true });
execFileSync(tar, ['-a', '-cf', zip, '-C', work, 'Que es LinkAIs.pdf', 'LinkAIs'], { stdio: 'inherit' });
sum(zip);

// Mac y Linux: solo el motor y la web. Node lo pone el instalador si no lo tienes.
const unix = path.join(out, 'LinkAIs-unix.tar.gz');
fs.rmSync(unix, { force: true });
execFileSync(tar, ['-czf', unix, '-C', root, 'src', 'public', 'package.json', 'LICENSE'], { stdio: 'inherit' });
sum(unix);

// El instalador. El icono es el mismo PNG metido en un .ico.
const iscc = [process.env.ISCC, path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  path.join(process.env['ProgramFiles(x86)'] ?? '', 'Inno Setup 6', 'ISCC.exe'), path.join(process.env.ProgramFiles ?? '', 'Inno Setup 6', 'ISCC.exe')].find((p) => p && fs.existsSync(p));
if (!iscc) throw new Error('Falta Inno Setup 6 para hacer el instalador: winget install JRSoftware.InnoSetup');
const png = fs.readFileSync(path.join(root, 'public', 'icon-192.png'));
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head[6] = 192; head[7] = 192; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
const icon = path.join(work, 'linkais.ico');
fs.writeFileSync(icon, Buffer.concat([head, png]));
execFileSync(iscc, ['/Qp', `/DSource=${dir}`, `/DOut=${out}`, `/DIcon=${icon}`, `/DVersion=${version}`, path.join(root, 'app', 'installer.iss')], { stdio: 'inherit' });
sum(path.join(out, 'LinkAIs-instalar.exe'));

fs.rmSync(work, { recursive: true, force: true });
