// La primera vez: cómo se usa y qué más se puede conectar.
import { h, morphKids } from './dom.js';
import { slide } from './motion.js';
const icon = (name) => h('i-con', { name });
const card = (who, name, title) => h('div', { class: `t-task ${who}` }, h('b', {}, title), h('small', { class: who }, name));
const STEPS = [
  ['Elige una carpeta', 'Un proyecto que ya tengas o una carpeta nueva. No hace falta que use git.', () => h('div', { class: 't-list' }, [['Tienda', 'codex'], ['App de rutas', 'claude'], ['Añadir proyecto', '']].map(([n, c]) => h('span', { class: c ? '' : 'add' }, c ? h('i', { class: `t-dot ${c}` }) : icon('plus'), n)))],
  ['Pide lo que quieras', 'Escribe con tus palabras. Si falta algo importante, te preguntarán antes de empezar.', () => h('div', { class: 't-chat' }, h('span', { class: 't-said' }, 'Quiero cupones en la tienda, uno por cliente'), h('span', { class: 't-reply' }, h('i'), h('i')))],
  ['Aprueba el plan', 'Verás qué hace cada IA y por qué. Desliza una tarea para pasarla a la otra. Hasta que no lo apruebes, nadie escribe nada.', () => h('div', { class: 't-plan' }, card('codex', 'Codex', 'Calcular el descuento'), card('claude', 'Claude', 'Campo de cupón'), card('codex', 'Codex', 'Pruebas'))],
  ['Decide qué se queda', 'Trabajan en una copia y se revisan entre ellas. Tu carpeta cambia cuando mantienes pulsado Integrar.', () => h('div', { class: 't-merge' }, h('span', { class: 'btn' }, h('span', { class: 't-fill' }), icon('merge'), h('span', {}, 'Integrar')))],
  ['Suma todas tus cuentas', 'Varias de Claude, varias de Codex: la personal, la del trabajo… Eliges cuál usa cada proyecto y cuánto puede gastar.', () => h('div', { class: 't-list' }, [['Claude personal', 'claude'], ['Claude del trabajo', 'claude'], ['Codex', 'codex']].map(([n, c]) => h('span', {}, h('i', { class: `t-dot ${c}` }), n)))],
  ['Conecta lo que ya usas', 'IAs gratis en tu PC con LM Studio, tus conectores, el móvil y la voz. Todo es opcional, y ahora verás cómo se hace cada cosa.', () => h('div', { class: 't-more' }, [['local', 'LM Studio'], ['link', 'Conectores'], ['phone', 'Móvil'], ['mic', 'Voz']].map(([i, n]) => h('span', {}, icon(i), n)))],
];
export function tour({ dialog, closeDialog, onEnd, last }) {
  let at = 0;
  const panes = STEPS.map(([title, text, art], i) => h('section', { class: 't-step', hidden: i > 0 }, h('div', { class: 't-art', 'aria-hidden': 'true' }, art()), h('h2', {}, title), h('p', {}, text)));
  const foot = h('div', { class: 't-foot' });
  const go = (to) => {
    if (to < 0) return;
    if (to === STEPS.length) { closeDialog(); return onEnd(); }
    const from = at; at = to;
    slide(panes[from], panes[to], to > from ? 1 : -1); draw();
  };
  const draw = () => morphKids(foot, [
    h('div', { class: 't-dots', key: 'd', role: 'img', 'aria-label': `Paso ${at + 1} de ${STEPS.length}` }, STEPS.map((_, i) => h('i', { class: i === at ? 'on' : '' }))),
    h('button', { type: 'button', class: 'btn quiet', key: 'back', onclick: () => (at ? go(at - 1) : closeDialog()) }, h('span', {}, at ? 'Atrás' : 'Saltar')),
    h('button', { type: 'button', class: 'btn', key: 'next', onclick: () => go(at + 1) }, h('span', {}, at === STEPS.length - 1 ? last : 'Siguiente'))]);
  draw();
  const root = h('div', { class: 'tour', onkeydown: (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && at + d < STEPS.length) go(at + d); } }, h('div', { class: 't-stage' }, panes), foot);
  dialog('', root);
  foot.lastChild.focus({ preventScroll: true });
}
