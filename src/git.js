import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const exec = promisify(execFile);
export async function git(cwd, ...args) {
  try {
    const { stdout } = await exec('git', args, { cwd, windowsHide: true, maxBuffer: 50e6 });
    return stdout.replace(/\s+$/, '');
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error(fs.existsSync(cwd) ? 'No encuentro git en este ordenador.' : `La carpeta ya no existe: ${cwd}`);
    throw new Error(`git ${args[0]}: ${(e.stderr || e.stdout || e.message).trim()}`);
  }
}

export async function isRepoRoot(dir) {
  try { return path.relative(fs.realpathSync.native(await git(dir, 'rev-parse', '--show-toplevel')), fs.realpathSync.native(dir)) === ''; } catch { return false; }
}

/** Deja la carpeta lista como repositorio. No toca carpetas con contenido sin git. */
export async function prepareRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  if (!(await isRepoRoot(dir))) {
    if (fs.readdirSync(dir).length) throw new Error('Esa carpeta tiene archivos pero no es la raíz de un repositorio git. Ejecuta git init y haz un primer commit antes de añadirla.');
    await git(dir, 'init', '-b', 'main');
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n.env\n.env.*\n.venv/\n__pycache__/\ndist/\n');
    await git(dir, 'add', '.gitignore');
    await git(dir, 'commit', '-m', 'Inicio del proyecto');
  }
  try { await git(dir, 'rev-parse', 'HEAD'); } catch { throw new Error('El repositorio no tiene ningún commit todavía. Haz el primero antes de añadirlo.'); }
}

export async function addWorktree(repo, dir, branch) {
  const base = await git(repo, 'branch', '--show-current');
  if (!base) throw new Error('El proyecto no está en ninguna rama (detached HEAD).');
  const sha = await git(repo, 'rev-parse', 'HEAD');
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  await git(repo, 'worktree', 'add', '-b', branch, dir, sha);
  return { base, sha };
}

export async function commitAll(wt, message) {
  await git(wt, 'add', '-A');
  if (!(await git(wt, 'status', '--porcelain'))) return null;
  await git(wt, 'commit', '-m', message);
  return git(wt, 'rev-parse', 'HEAD');
}

// Solo se usa en copias creadas por la plataforma: descarta lo que dejó a medias un intento interrumpido.
export async function resetWorktree(wt) {
  await git(wt, 'reset', '--hard');
  await git(wt, 'clean', '-fd');
}

export async function mergeRun(repo, run) {
  const cur = await git(repo, 'branch', '--show-current');
  if (cur !== run.base) throw new Error(`El proyecto está en la rama «${cur}» y este trabajo salió de «${run.base}». Cambia de rama y vuelve a intentarlo.`);
  if (await git(repo, 'status', '--porcelain', '--untracked-files=no')) throw new Error('Tienes cambios sin guardar en el proyecto. Haz commit o guárdalos antes de integrar.');
  try {
    await git(repo, 'merge', '--no-ff', '-m', `Integra: ${run.title}`, run.branch);
  } catch (e) {
    await git(repo, 'merge', '--abort').catch(() => {});
    throw new Error(`No se ha podido integrar y el proyecto queda como estaba. ${e.message}`);
  }
}

export async function removeWorktree(repo, run, { force = false } = {}) {
  if (run.worktree && fs.existsSync(run.worktree)) await git(repo, 'worktree', 'remove', '--force', run.worktree);
  await git(repo, 'branch', force ? '-D' : '-d', run.branch);
}
