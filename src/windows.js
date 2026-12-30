// Archivos que Windows no te deja leer en tu propio proyecto. Los suele crear la cuenta aislada de Codex.
// Se arregla con un permiso de administrador que concedes tú: solo recuperan los permisos normales de su carpeta.
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const LINE = 7500; // cmd no admite órdenes más largas
/** Las órdenes, en tandas: una lista de archivos y lo mismo para cada uno. Se saltan los nombres que cmd podría interpretar. */
export function repairLines(dir, list) {
  const odd = /["%^&|<>!\r\n]/, user = os.userInfo().username;
  if (odd.test(dir) || odd.test(user)) return [];
  // Primero se recupera la carpeta o el archivo; después, lo que haya dentro.
  const wrap = (names) => `cd /d "${dir}" && for %f in (${names.join(' ')}) do (takeown /F %f & icacls %f /reset /L /Q & icacls %f /setowner "${user}" /T /C /L /Q & icacls %f /reset /T /C /L /Q)`;
  const groups = [[]];
  for (const f of list) {
    const rel = path.relative(dir, path.resolve(dir, f));
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || odd.test(rel)) continue;
    const name = `".\\${rel}"`;
    if (groups.at(-1).length && wrap([...groups.at(-1), name]).length > LINE) groups.push([]);
    groups.at(-1).push(name);
  }
  return groups.filter((g) => g.length).map(wrap);
}
/** Abre el aviso de administrador de Windows. Devuelve false si dices que no. */
const elevate = (line) => new Promise((ok) => {
  // La orden viaja por el entorno: así no hay que escaparla para PowerShell.
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "try { Start-Process -FilePath $env:ComSpec -ArgumentList $env:AIP_LINE -Verb RunAs -WindowStyle Hidden -Wait } catch { exit 1 }"],
    { windowsHide: true, timeout: 180_000, env: { ...process.env, AIP_LINE: `/d /s /c "${line}"` } }, (e) => ok(!e));
});
export async function repair(dir, list, run = elevate) {
  const [line] = repairLines(dir, list); // una tanda, un aviso; si quedan más, se vuelve a pulsar
  if (!line) throw new Error('Esos nombres de archivo no se pueden arreglar desde aquí.');
  if (!await run(line)) throw new Error('Windows no ha recibido tu permiso, así que no se ha cambiado nada.');
}
