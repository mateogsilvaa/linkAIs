import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Datos y copias de trabajo fuera de los repositorios del usuario.
export const HOME = process.env.AIP_HOME || path.join(os.homedir(), '.aiplatform');
export const PORT = Number(process.env.AIP_PORT || 4317);

/** Archivos de un momento, que pueden llevar claves. Aquí, y no en la carpeta temporal, para poder barrerlos. */
export const tempFile = (ext) => { const d = path.join(HOME, 'tmp'); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return path.join(d, `${randomUUID()}.${ext}`); };
/** Al arrancar: si el motor se cerró de golpe, pudieron quedar claves o una grabación a medias. */
export function sweep(home) {
  try {
    fs.rmSync(path.join(home, 'tmp'), { recursive: true, force: true });
    for (const n of fs.readdirSync(home)) if (/^voz-[0-9a-f-]{36}(\.wav)?$/.test(n)) fs.rmSync(path.join(home, n), { recursive: true, force: true });
  } catch (e) { console.error(`Archivos temporales: ${e.message}`); }
}

export const DEFAULT_LIMITS = {
  // Porcentaje del plan a partir del cual la plataforma deja de usar cada IA.
  claude: { short: 80, week: 80 },
  codex: { short: 80, week: 80 },
};

export const DEFAULT_PROJECT_SETTINGS = {
  // Tokens nuevos (sin caché) por IA en los últimos 7 días. 0 = sin tope propio.
  weeklyTokens: { claude: 0, codex: 0 },
  coordinator: 'claude',
  coordinatorModel: 'sonnet',
  maxTasks: 8,
  // Cuántas IAs pueden escribir a la vez, cada una en su copia. Puede haber varias de la misma.
  parallel: 3,
  // Antes de empezar, la otra IA discute el reparto.
  secondOpinion: true,
  // Qué IAs pueden recibir archivos y mensajes de este proyecto.
  allow: { claude: true, codex: true },
  // Qué cuenta de cada IA usa el proyecto.
  accounts: { claude: 'main', codex: 'main' },
  // Nombres de servidores MCP que los planes pueden usar, y búsqueda en internet.
  connections: [],
  web: false,
  // Usa el modo rápido de Codex si la persona lo tiene puesto en su configuración.
  fast: true,
  // Claude puede ejecutar lo que necesite, con su propio control de riesgos. Si se quita, solo una lista corta.
  open: true,
  // Los planes empiezan solos y lo que pasa la revisión se integra solo.
  auto: false,
  notes: '',
};

export const CLAUDE_MODELS = [
  { id: 'opus', efforts: ['low', 'medium', 'high', 'xhigh', 'max'], hint: 'el más capaz y el que más cuota gasta' },
  { id: 'sonnet', efforts: ['low', 'medium', 'high'], hint: 'equilibrado' },
  { id: 'haiku', efforts: [], hint: 'rápido y barato, tareas sencillas' },
];

// Los agentes usan la suscripción, nunca una clave de API que haya en el entorno.
export function agentEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(ANTHROPIC_|CLAUDECODE|CLAUDE_CODE_|CLAUDE_AGENT_|OPENAI_|CODEX_API_KEY)/i.test(k)) delete env[k];
  }
  return env;
}
