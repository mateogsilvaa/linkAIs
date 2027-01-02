// Qué puedes hacer con LinkAIs: qué está listo, cómo se prepara lo demás y un botón que lo hace.
import { h, morphKids } from './dom.js';
const icon = (name) => h('i-con', { name });
const steps = (...items) => h('ol', { class: 'howto' }, items.map((x) => h('li', {}, h('span', {}, x))));
const link = (href, label) => h('a', { class: 'btn quiet', href, target: '_blank', rel: 'noopener', key: href }, icon('open'), h('span', {}, label));

const i = (c, ...k) => h('i', { class: c }, ...k), many = (n, f) => Array.from({ length: n }, (_, x) => f(x));
/** Cada cosa, dibujada. Son piezas de la propia app, no fotos. */
const ART = {
  claude: () => [i('orb claude'), i('plug'), i('orb me', icon('check'))],
  codex: () => [i('orb codex'), i('plug'), i('orb me', icon('check'))],
  project: () => i('folder', i(''), i(''), h('b', {}, 'Tu proyecto')),
  ask: () => i('talk', i('mine', 'Quiero cupones en la tienda'), i('yours claude', i(''), i(''))),
  accounts: () => i('people', i('claude', 'Personal'), i('claude', 'Trabajo'), i('codex', 'Personal')),
  local: () => i('laptop', i('screen', icon('local'), h('b', {}, 'Gratis')), i('base')),
  links: () => i('hub', h('svg', { viewBox: '0 0 200 120', 'aria-hidden': 'true' }, [[34, 26], [166, 26], [34, 94], [166, 94]].map(([x, y]) => h('line', { x1: 100, y1: 60, x2: x, y2: y }))), h('img', { src: 'icon.svg', alt: '', width: 44, height: 44 }), ...['Notion', 'GitHub', 'Datos', 'Correo'].map((n) => i('spot', n))),
  phone: () => i('mobile', i('mine'), i('yours claude'), i('mine'), i('yours codex')),
  voice: () => i('wave', ...many(17, (x) => h('i', { style: { '--h': `${22 + Math.round(70 * Math.abs(Math.sin(x * 1.35) * Math.sin((x + 1) * 0.175)))}%`, '--d': `${x * -90}ms` } }))),
  files: () => [i('orb me', icon('clip')), i('arrow', icon('back')), i('checks', i('job', icon('check'), 'Foto.jpg'), i('job', icon('check'), 'Guía.pdf'))],
  merge: () => [i('sheet', i('add'), i('add'), i('del')), i('arrow', icon('back')), i('folder small', i(''), i(''))],
  auto: () => [i('checks', i('job', icon('check'), 'Plan'), i('job', icon('check'), 'Revisión')), i('arrow', icon('back')), i('folder small', i(''), i(''))],
  team: () => i('checks', i('job on', i('spin'), 'Codex 1'), i('job on', i('spin'), 'Codex 2'), i('job on', i('spin'), 'Claude 1')),
  goal: () => i('loop', h('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, h('circle', { cx: 60, cy: 60, r: 46 }), h('circle', { cx: 60, cy: 60, r: 46, class: 'go' })), i('orb me', icon('check'))),
  more: () => i('talk', i('job', icon('check'), 'Reservas'), i('mine', 'Y añade un mapa'), i('job on', i('spin'), 'Mapa')),
  notices: () => [i('orb me', icon('check')), i('arrow', icon('back')), i('checks', i('job', icon('check'), 'Terminado'), i('job on', icon('send'), 'Te necesita'))],
  term: () => i('talk', i('mine', 'linkais'), i('yours codex', i(''), i(''))),
  quota: () => i('bars', i('claude', i('')), i('codex', i(''))),
};
const art = (id) => h('span', { class: `g-art a-${id}`, 'aria-hidden': 'true' }, ART[id]());

export function createHelp({ S, AWAY, NAMES, dialog, closeDialog, act }) {
  let box = null, open = null, last = null;
  const btn = (label, ic, f, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, key: label, onclick: () => { closeDialog(); f(); } }, icon(ic), h('span', {}, label));
  const pc = (...b) => (AWAY ? h('p', { class: 'mute' }, 'Esto se prepara en tu ordenador. Después lo tendrás también aquí.') : h('div', { class: 'btns' }, b));
  const ai = (id) => {
    const q = S.quota?.[id], a = q?.accounts?.find((x) => x.id === 'main'), ok = q && !(a ? a.error : q.error);
    return [id, 'chat', NAMES[id], `Con tu suscripción de ${id === 'claude' ? 'Claude' : 'ChatGPT'}, sin claves`, !q ? null : a?.opening ? ['wait', 'Iniciando sesión'] : ok ? ['ok', 'Conectado'] : ['bad', 'Falta'], () => [
      ok ? h('p', {}, `Ya está conectado. LinkAIs usa tu sesión del programa oficial de ${NAMES[id]} y nunca ve tu contraseña.`)
        : steps(...(id === 'codex' ? ['Instala Codex, si aún no lo tienes, y vuelve a abrir LinkAIs.'] : []), 'Pulsa «Iniciar sesión». Se abre una ventana del programa oficial.', `Entra con tu cuenta de ${id === 'claude' ? 'Claude' : 'ChatGPT'} en el navegador. Al acabar, aquí pondrá «Conectado».`),
      !ok && pc(btn('Iniciar sesión', 'open', () => act.login(id)), id === 'codex' && link('https://github.com/openai/codex', 'Instalar Codex'))]];
  };
  const topics = () => {
    const many = ['claude', 'codex'].reduce((n, id) => n + Math.max(0, (S.quota?.[id]?.accounts?.length ?? 1) - 1), 0);
    const local = S.local?.models?.filter((m) => !m.embed).length ?? 0, used = S.data?.project.settings.connections?.length ?? 0, phone = act.phones();
    const optional = ['', 'Opcional'];
    return [['Para empezar', [
      ai('claude'), ai('codex'),
      ['project', 'plus', 'Tu proyecto', 'Una carpeta que ya tengas o una nueva', S.projects?.length ? ['ok', S.projects.length === 1 ? '1 proyecto' : `${S.projects.length} proyectos`] : ['bad', 'Falta'], () => [
        steps('Pulsa «Añadir proyecto».', 'Escribe dónde está la carpeta. LinkAIs te va sugiriendo.', 'Listo. No hace falta que use git: LinkAIs guarda el historial aparte y no crea nada dentro.'), h('div', { class: 'btns' }, btn('Añadir proyecto', 'plus', act.project))]],
      ['ask', 'send', 'Pedir algo', 'Con tus palabras, como a una persona', null, () => [
        h('p', {}, 'Cuenta qué quieres conseguir. Si falta algo importante, te preguntarán. Cuando sea un trabajo, verás un plan y nadie escribirá nada hasta que lo apruebes. Prueba con una de estas:'),
        h('div', { class: 'btns' }, ['Explícame cómo está organizado este proyecto.', 'Busca los fallos más importantes y propón cómo arreglarlos.', '¿Qué ha cambiado en los últimos trabajos?'].map((t) => btn(t, 'send', () => act.write(t), 'quiet')))]],
    ]], ['Conectar más cosas', [
      ['accounts', 'swap', 'Varias cuentas', 'La personal y la del trabajo de la misma IA, cada una en su proyecto', many ? ['ok', `${many} más`] : optional, () => [
        steps('Pulsa el botón de la IA que quieras y ponle un nombre a la cuenta.', 'Inicia sesión en la ventana que se abre. Si el navegador entra solo en tu cuenta de siempre, cámbiala ahí.', 'En Ajustes, elige qué cuenta usa cada proyecto.'),
        pc(btn('Otra de Claude', 'plus', () => act.account('claude')), btn('Otra de Codex', 'plus', () => act.account('codex')))]],
      ['local', 'local', 'IA en tu PC', 'Con LM Studio u Ollama. Gratis y sin gastar cuota', local ? ['ok', local === 1 ? '1 modelo' : `${local} modelos`] : optional, () => [
        steps('Instala LM Studio y ábrelo.', 'Busca un modelo dentro de LM Studio y descárgalo. Con 16 GB de memoria va bien uno de 4 a 6 GB.', 'En su pestaña Developer, activa «Start server». LinkAIs lo encuentra solo.', 'Para hablar con ella, pulsa el logo que hay junto a la caja de texto y elige «IA local».'),
        h('p', { class: 'mute' }, 'Si usas Ollama, basta con tenerlo abierto y con algún modelo descargado.'),
        h('div', { class: 'btns' }, btn(local ? 'Ver mis modelos' : 'Comprobar la conexión', 'local', act.local), !local && link('https://lmstudio.ai', 'Descargar LM Studio'))]],
      ['links', 'link', 'Tus conectores', 'Notion, GitHub, tu base de datos…', used ? ['ok', `${used} en este proyecto`] : optional, () => [
        h('p', {}, 'Un conector deja que las IAs usen otro servicio. También se llaman «servidores MCP».'),
        steps('¿Ya lo usas en Claude Code o en Codex? Entonces LinkAIs ya lo ve: actívalo en los Ajustes del proyecto.', '¿Es nuevo? Busca «MCP» en la web de ese servicio y copia lo que te den: una dirección, un comando o un bloque de texto.', 'Pulsa «Añadir conector», pégalo tal cual y listo.'),
        h('p', { class: 'mute' }, 'El plan te dice qué tarea usará cada conector antes de que lo apruebes.'),
        h('div', { class: 'btns' }, !AWAY && btn('Añadir conector', 'plus', act.connector), S.id && btn('Ver los que tengo', 'link', act.links, 'quiet'))]],
      ['term', 'open', 'En la terminal', 'Lo mismo, escribiendo «linkais»', optional, () => [
        steps('Abre una terminal en la carpeta de tu proyecto.', 'Escribe «linkais» y pide lo que quieras.', 'Elige con las flechas: empezar el plan, ver los cambios o integrarlos. Con / salen todas las órdenes.'),
        h('p', { class: 'mute' }, 'Es el mismo motor: lo que hagas allí lo ves aquí y en el móvil. Lo tienes con el instalador; desde el código, escribe antes «npm link» en la carpeta de LinkAIs.')]],
      ['phone', 'phone', 'Tu móvil', 'Sigue los trabajos desde cualquier sitio', AWAY ? ['ok', 'Conectado'] : phone ? ['ok', phone === 1 ? '1 móvil' : `${phone} móviles`] : optional, () => [
        steps('Instala Tailscale en el ordenador y en el móvil, con la misma cuenta. Es gratis para uso personal.', 'Pulsa «Conectar el móvil» y activa el acceso.', 'Escanea el código con la cámara y añade LinkAIs a la pantalla de inicio.'), pc(btn('Conectar el móvil', 'phone', act.phone))]],
    ]], ['Que trabajen solas', [
      ['team', 'jobs', 'En equipo', 'Varias a la vez, hablándose por un tablón', null, () => [
        h('p', {}, 'Para lo normal, una programa y la otra revisa. Si es grande y se puede separar, o si pides que se lo repartan, Claude y Codex discuten quién hace qué y se ponen a la vez, cada una en su copia. Puede haber varios Codex o varios Claude.'),
        steps('Pide algo grande. En la conversación verás el debate y el reparto.', 'Mientras trabajan, el tablón del trabajo enseña lo que se dicen.', 'Escribe tú también en el tablón: les llega enseguida, sin parar el trabajo.'),
        h('p', { class: 'mute' }, 'En Ajustes eliges cuántas escriben a la vez.')]],
      ['auto', 'check', 'Aprobar solo', 'Los planes empiezan y se integran sin preguntarte', S.data?.project.settings.auto ? ['ok', 'Activado'] : optional, () => [
        h('p', {}, 'Tú pides y ellas hacen el resto. Los planes empiezan solos y lo que pasa la revisión llega a tu carpeta.'),
        steps('Pulsa el logo que hay junto a la caja de texto.', 'Elige «Aprobar todo solo» y actívalo. Es para ese proyecto.', 'Si la revisión ve un problema, no se integra: te espera.'),
        h('div', { class: 'btns' }, btn(S.data?.project.settings.auto ? 'Quitarlo' : 'Activarlo aquí', 'check', act.auto))]],
      ['goal', 'refresh', 'Sin parar', 'Dan vueltas hasta conseguir tu objetivo', S.data?.project.goal?.state === 'on' ? ['wait', 'En marcha'] : optional, () => [
        h('p', {}, 'Escribe un objetivo grande. Planifican, trabajan, comprueban qué falta y vuelven a empezar. Cuando una dice que está conseguido, lo comprueba la otra.'),
        steps('Di qué quieres y cómo se sabrá que está conseguido.', 'Mira tus topes en Consumo: es lo máximo que pueden gastar.', 'Encima de la caja de texto ves la vuelta por la que van y puedes parar cuando quieras.'),
        h('p', { class: 'mute' }, 'Trabajan en una copia. Tu carpeta no cambia hasta el final, y solo si tienes puesto «Aprobar solo» o lo integras tú.'),
        h('div', { class: 'btns' }, btn('Poner un objetivo', 'play', act.goal))]],
    ]], ['En el día a día', [
      ['notices', 'send', 'Avisos', 'Cuando te necesiten o hayan acabado', act.noticesOn() ? ['ok', 'Activados'] : optional, () => [
        h('p', {}, 'Te llega un aviso cuando un plan espera tu visto bueno, cuando un trabajo termina y cuando algo se atasca. Si ya lo estás mirando, no.'),
        AWAY ? steps('En el iPhone, abre LinkAIs desde la pantalla de inicio.', 'Activa los avisos en Ajustes y acepta el permiso.') : steps('En este ordenador ya funcionan, aunque la ventana esté cerrada.', 'En el móvil, abre LinkAIs allí y actívalos en sus Ajustes.'),
        S.id && h('div', { class: 'btns' }, btn('Ajustar los avisos', 'settings', act.notices))]],
      ['files', 'clip', 'Adjuntar archivos', 'Fotos, documentos, datos o un ZIP', null, () => [
        steps('Pulsa el clip de la caja de texto. En el ordenador también puedes soltar los archivos en la ventana o pegar una captura.', 'Escribe qué quieres que hagan con ellos y envía.'),
        h('p', { class: 'mute' }, 'Hasta 10 por mensaje y 100 MB cada uno. Se guardan en tu ordenador, fuera de la carpeta del proyecto. La IA local solo puede leer los de texto.')]],
      ['voice', 'mic', 'Hablar', 'En vez de escribir. Tu voz no sale de tu ordenador', S.voice?.state === 'ready' ? ['ok', 'Activado'] : optional, () => [
        h('p', { class: 'mute' }, 'De momento, solo si tu ordenador tiene Windows.'), steps('Activa la voz una vez. Se descargan 199 MB.', 'Pulsa el micrófono de la caja de texto y habla.', 'Vuelve a pulsarlo y revisa el texto antes de enviarlo.'), pc(btn(S.voice?.state === 'ready' ? 'Probar la voz' : 'Activar la voz', 'mic', act.voice))]],
      ['merge', 'merge', 'Integrar los cambios', 'Pasan a tu carpeta solo cuando tú lo dices', null, () => [
        steps('Las IAs trabajan en una copia. Cuando acaban, pulsa «Ver cambios» para ver cada línea.', 'Si te gusta, mantén pulsado «Integrar». También puedes escribir «intégralo» en la conversación.', 'Si algo choca, no se pierde nada: el propio trabajo te dice qué pasa y te da el botón que lo arregla.'),
        S.id && !AWAY && h('div', { class: 'btns' }, btn('Revisar permisos de mis archivos', 'search', act.locked, 'quiet'))]],
      ['more', 'chat', 'Pedir más a la vez', 'No hace falta esperar a que acaben', null, () => [h('p', {}, 'Escribe cuando quieras. Lo nuevo aparece abajo, en orden, y si apruebas otro plan se suma al trabajo que ya está en marcha. Encima de la caja de texto tienes siempre cómo va.')]],
      ['quota', 'usage', 'Cuidar tu cuota', 'Pon un tope a cada IA', null, () => [h('p', {}, 'En Consumo ves lo que queda de cada plan. Arrastra la marca de cada barra: al llegar ahí, LinkAIs deja de usar esa IA y pasa sus tareas a la otra.'), h('div', { class: 'btns' }, btn('Ver consumo', 'usage', act.usage, 'quiet'))]],
    ]]];
  };
  const badge = (state) => (state ? h('span', { class: `g-state ${state[0]}` }, state[0] === 'ok' && icon('check'), state[1]) : null);
  const to = (id) => { last = open; open = id; draw(); box.closest('dialog').scrollTop = 0; box.animate([{ opacity: 0, transform: `translateX(${id ? 26 : -26}px)` }, { opacity: 1, transform: 'none' }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320, easing: 'cubic-bezier(.2,.8,.2,1)' }); (id ? box.querySelector('.g-back') : box.querySelector(`[data-key="${last}"]`))?.focus({ preventScroll: true }); };
  function draw() {
    if (!box?.isConnected) return;
    const groups = topics(), close = h('button', { type: 'button', class: 'round small', 'aria-label': 'Cerrar', onclick: closeDialog }, icon('close'));
    const one = open && groups.flatMap(([, l]) => l).find(([id]) => id === open);
    if (one) {
      const [id, , name, hint, state, body] = one;
      return morphKids(box, [h('header', { key: 'h1' }, h('button', { type: 'button', class: 'btn quiet g-back', onclick: () => to(null) }, icon('back'), h('span', {}, 'Todo')), close),
        h('div', { class: 'g-one', key: `one-${id}` }, art(id), h('div', { class: 'g-title' }, h('h2', {}, name), badge(state)), h('p', { class: 'mute' }, hint), h('div', { class: 'g-body' }, body()))]);
    }
    morphKids(box, [h('header', { key: 'h0' }, h('h2', {}, 'Qué puedes hacer'), close),
      ...groups.map(([title, list]) => h('section', { key: title }, h('h3', {}, title), h('div', { class: 'g-tiles' }, list.map(([id, , name, , state]) => h('button', { type: 'button', class: 'g-tile', key: id, onclick: () => to(id) }, art(id), h('span', { class: 'g-name' }, h('b', {}, name), badge(state))))))),
      h('div', { class: 'btns', key: 'end' }, h('button', { type: 'button', class: 'btn quiet', onclick: () => act.tour() }, icon('play'), h('span', {}, 'Ver el tutorial')))]);
  }
  return { draw, show(id) {
    const falta = ['claude', 'codex'].find((x) => S.quota && (S.quota[x].accounts?.find((a) => a.id === 'main')?.error ?? S.quota[x].error));
    open = id ?? null;
    box = h('div', { class: 'guide' }); dialog('guide-dlg', box); draw();
    (falta && !id ? box.querySelector(`[data-key="${falta}"]`) : box.querySelector('button')).focus({ preventScroll: true });
  } };
}
