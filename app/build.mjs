// npm run app:build — compila la ventana en Rust y deja LinkAIs.exe en la raíz.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const local = path.join(os.homedir(), '.cargo', 'bin', 'cargo.exe');
const find = (dir, ok, depth = 7) => {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isFile() && ok(p)) return p;
    if (e.isDirectory() && depth) { const f = find(p, ok, depth - 1); if (f) return f; }
  }
};
// Con Visual Studio se usa su enlazador. Sin él, todo va con LLVM-MinGW: mezclarlo con el enlazador GNU de Rust da un programa que no arranca.
const dlltool = find(path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages'), (p) => p.endsWith('llvm-dlltool.exe'), 3);
const target = dlltool ? 'x86_64-pc-windows-gnullvm' : null;
const args = ['build', '--release', ...(target ? ['--target', target] : [])];
// Sin esto, el programa llevaría dentro las rutas de quien lo compila.
const flags = [`--remap-path-prefix=${os.homedir()}=~`, ...(target ? [`-Cdlltool=${dlltool}`, '-Ctarget-feature=+crt-static'] : [])];
const env = { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f'), ...(target ? {
  CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER: path.join(path.dirname(dlltool), 'x86_64-w64-mingw32-clang.exe'),
} : {}) };
execFileSync(fs.existsSync(local) ? local : 'cargo', args, { cwd: here, env, stdio: 'inherit' });

const out = path.join(here, 'target', target ?? '', 'release');
const exe = path.join(root, 'LinkAIs.exe');
const tmp = path.join(out, 'LinkAIs.exe');
fs.copyFileSync(path.join(out, 'linkais.exe'), tmp + '.tmp');
// El icono y la ficha (nombre, versión y autor) se añaden después de compilar: así no hace falta ninguna herramienta de Microsoft.
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'icon.ps1'), tmp + '.tmp', path.join(here, 'icon.png'), JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version], { stdio: 'inherit' });
try { fs.copyFileSync(tmp + '.tmp', exe); } catch (e) { 
  if (e.code !== 'EBUSY' && e.code !== 'EPERM') throw e;
  throw new Error(fs.existsSync(exe) ? 'LinkAIs está abierto. Ciérralo y vuelve a compilar.'
    : 'No me dejan crear LinkAIs.exe. Suele ser el antivirus: mira su cuarentena, permite el archivo si te fías y vuelve a compilar.');
}
fs.rmSync(tmp + '.tmp');

// Con el compilador GNU, el cargador de WebView2 va en un archivo aparte.
if (fs.readFileSync(exe).includes('WebView2Loader.dll')) {
  const dll = find(path.join(os.homedir(), '.cargo', 'registry', 'src'), (p) => p.endsWith('WebView2Loader.dll') && /[\\\\/]x64[\\\\/]/.test(p));
  if (!dll) throw new Error('Falta WebView2Loader.dll');
  fs.copyFileSync(dll, path.join(root, 'WebView2Loader.dll'));
}
console.log(`Listo: ${exe}`);
