import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.js';

// Dónde se define algo, su código y quién lo usa, en una sola llamada. Sin esto una IA busca, abre y vuelve a buscar, y cada paso
// relee todo lo anterior. La idea es de codegraph (github.com/colbymchenry/codegraph); aquí basta con git y la sangría.
const CODE = /\.(m?[jt]sx?|cjs|py|rb|go|rs|java|kt|swift|c|h|cc|hpp|cpp|cs|php|lua|gd|sql|vue|svelte|astro|css|scss|sh|ps1)$/i;
const SKIP = /(^|\/)(node_modules|dist|build|vendor|\.env[^/]*)(\/|$)|\.min\./i;
const BODY = 90, USES = 15;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const indent = (l) => l.match(/^\s*/)[0].replaceAll('\t', '    ').length;
const defines = (name) => { const n = esc(name); return new RegExp(`\\b(?:function\\*?|class|interface|type|enum|struct|trait|impl|def|fn|func|fun|module|namespace|const|let|var|val|static|record|create\\s+table)\\s+(?:\\([^)]*\\)\\s*)?${n}(?![\\w$])|^\\s*(?:(?:public|private|protected|internal|static|async|override|final|export|get|set|[\\w<>\\[\\],*&:?]+)\\s+)*${n}\\s*(?:<[^>]*>)?\\([^;]*\\)[^;=]*\\{\\s*$|^\\s*${n}\\s*[:=]\\s*(?:async\\s*)?(?:function|\\([^)]*\\)\\s*=>|\\w+\\s*=>)`, 'i'); };

/** Cuántos archivos de código hay: en un proyecto pequeño la herramienta estorba más que ayuda. */
export const codeFiles = async (cwd) => (await git(cwd, 'ls-files', '-z')).split('\0').filter((f) => CODE.test(f) && !SKIP.test(f)).length;

export async function lookup(cwd, names) {
  const out = [];
  for (const name of [...new Set(names.map((n) => n.trim().replace(/\(\)$/, '').split(/[.#]|::/).at(-1)))].filter((n) => /^[\w$-]{2,80}$/.test(n)).slice(0, 6)) {
    const found = await git(cwd, 'grep', '-n', '-I', '-w', '-F', '--untracked', '-z', '-e', name).catch(() => '');
    const hits = found.split('\n').map((l) => l.split('\0')).filter((p) => p.length === 3 && CODE.test(p[0]) && !SKIP.test(p[0])).map(([file, line, text]) => ({ file, line: Number(line), text }));
    const is = defines(name), defs = hits.filter((h) => is.test(h.text)).slice(0, 3), uses = hits.filter((h) => !defs.includes(h));
    if (!hits.length) { out.push(`## ${name}\nNo aparece en el código.`); continue; }
    const bodies = defs.map((d) => {
      const all = fs.readFileSync(path.join(cwd, d.file), 'utf8').split(/\r?\n/), from = d.line - 1, base = indent(all[from]);
      let to = from + 1;
      while (to < all.length && to - from < BODY && (!all[to].trim() || indent(all[to]) > base || /^\s*[)\]}]/.test(all[to]))) { to++; if (/^\s*\}/.test(all[to - 1]) && indent(all[to - 1]) === base) break; }
      while (to > from + 1 && !all[to - 1].trim()) to--;
      return `${d.file}:${d.line}-${to}\n${all.slice(from, to).join('\n')}${to - from >= BODY ? '\n[… sigue …]' : ''}`;
    });
    out.push([`## ${name}`, ...bodies, uses.length ? `Aparece también en:\n${uses.slice(0, USES).map((u) => `${u.file}:${u.line}: ${u.text.trim().slice(0, 140)}`).join('\n')}${uses.length > USES ? `\n… y ${uses.length - USES} más` : ''}` : 'No se usa en ningún otro sitio.'].join('\n'));
  }
  return out.join('\n\n').slice(0, 20_000) || 'Di uno o varios nombres de funciones, clases o variables.';
}
