// Lo ejecuta Codex en cada paso: pasa el aviso a LinkAIs y devuelve lo que conteste. Si LinkAIs no está, Codex sigue como si nada.
import http from 'node:http';
let b = '';
for await (const d of process.stdin) b += d;
try {
  const m = JSON.parse(b);
  if (m.tool_name !== 'Bash') delete m.tool_response; // solo se recorta lo que sale de la consola; lo demás puede ser enorme
  const body = JSON.stringify(m);
  // Sin límite de tiempo propio: al acabar puede haber pruebas y una revisión. El tope lo pone Codex.
  const req = http.request(process.argv[2], { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (r) => {
    let out = ''; r.setEncoding('utf8'); r.on('data', (d) => { out += d; }); r.on('end', () => { if (r.statusCode === 200) process.stdout.write(out); });
  });
  req.on('error', () => {});
  req.end(body);
} catch { /* un aviso que no se entiende no para nada */ }
