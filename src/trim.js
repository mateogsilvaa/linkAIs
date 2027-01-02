// Lo que escupe un comando se queda en la conversación de la IA y se vuelve a leer en cada paso. Aquí se quita lo que no dice nada
// antes de que llegue: pruebas que pasan, líneas repetidas y barras de progreso. La idea es de rtk (github.com/rtk-ai/rtk); el código es propio.
const MIN = 1500, MAX = 9000, WIDE = 500;
const ANSI = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\))/g;
/** Leer un archivo o un cambio es pedir justo ese texto: no se recorta. */
const READS = /(?:^|[\s;&|("'])(?:cat|type|sed|awk|head|tail|less|more|nl|bat|gc|get-content|readfilesync|git\s+(?:show|diff|blame|cat-file))(?=$|[\s;&|)("'])/i;
const PASSED = /^\s*(?:[✔✓√]\s|ok \d+\b|PASS(?:ED)?\b(?!.*\bfail)|test .+ \.\.\. ok$|\S+::\S+ PASSED\b|--- PASS:|=== (?:RUN|PAUSE|CONT)\b)/i;
const LOUD = /\b(?:error|errors|fail|failed|failure|fatal|panic|exception|traceback|assert\w*|warning|warn|denied|not found|cannot|undefined)\b|[✖✗×]|^not ok|aviso|fallo/i;
const chars = (l) => l.reduce((n, x) => n + x.length + 1, 0);

/** El texto que merece la pena leer, o null si recortar no compensa. Nunca devuelve más de lo que había. */
export function trim(command, text) {
  if (typeof text !== 'string' || text.length < MIN) return null;
  // De una línea que se reescribe a sí misma solo cuenta cómo queda.
  let lines = text.replace(ANSI, '').replaceAll('\r\n', '\n').split('\n').map((l) => l.replace(/\r+$/, '').split('\r').at(-1).trimEnd());
  const out = [];
  let same = 0, passed = 0;
  const flush = () => { if (same) out.push(`[… la misma línea ${same} ${same === 1 ? 'vez' : 'veces'} más …]`); same = 0; };
  const reads = READS.test(command ?? '');
  for (const l of lines) {
    if (!reads && PASSED.test(l)) { passed++; continue; }
    if (out.length && l === out.at(-1) && !same) { if (l) same = 1; continue; }
    if (same && l === out.at(-1)) { same++; continue; }
    flush(); out.push(l);
  }
  flush();
  lines = out;
  if (passed) lines.push(`[${passed} líneas de pruebas que pasan, quitadas]`);
  if (!reads) {
    lines = lines.map((l) => (l.length > WIDE ? `${l.slice(0, WIDE)} [… ${l.length - WIDE} caracteres más]` : l));
    if (chars(lines) > MAX) {
      const room = (list, max) => { let n = 0, i = 0; while (i < list.length && (n += list[i].length + 1) <= max) i++; return i; };
      const head = room(lines, MAX * 0.2), tail = room([...lines].reverse(), MAX * 0.5), middle = lines.slice(head, lines.length - tail), loud = middle.filter((l) => LOUD.test(l)), keep = loud.slice(0, room(loud, MAX * 0.25));
      lines = [...lines.slice(0, head), `[… ${middle.length - keep.length} líneas quitadas${keep.length ? '; de ellas, las que parecen importantes' : ''} …]`, ...keep, ...(keep.length ? ['[…]'] : []), ...lines.slice(lines.length - tail)];
    }
  }
  const short = `${lines.join('\n').trim()}\n[LinkAIs ha recortado esta salida; la orden se ejecutó entera. Si te falta algo, pide solo ese trozo.]`;
  return short.length < text.length * 0.8 ? short : null;
}
/** La respuesta al aviso de un paso, en el idioma de cada programa. Solo la consola: lo demás ya viene medido. */
export function trimmed(m, author) {
  if (m.tool_name !== 'Bash') return null;
  const r = m.tool_response, text = typeof r === 'string' ? r : r?.stdout ?? r?.output;
  if (typeof text !== 'string' || r?.isImage) return null;
  const short = trim(typeof m.tool_input === 'string' ? m.tool_input : m.tool_input?.command, text);
  if (!short) return null;
  const saved = text.length - short.length;
  if (author === 'claude') return typeof r === 'object' ? { saved, hookSpecificOutput: { updatedToolOutput: { ...r, stdout: short } } } : null;
  // Codex cambia la salida por el motivo del «bloqueo»: la orden ya se ha ejecutado.
  const code = r?.exit_code ?? r?.metadata?.exit_code;
  return { saved, decision: 'block', reason: `${code == null ? '' : `Código de salida: ${code}\n`}${r?.stderr ? `${r.stderr}\n` : ''}${short}` };
}
