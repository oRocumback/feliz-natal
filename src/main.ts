import './style.css';

import { World, tuning } from './sim/world';
import { draw } from './render/draw';
import { attachPointer } from './input/pointer';
import { Theme } from './theme';
import { loadName, saveName, sanitize, renderGreeting, MAX_NAME } from './ui/greeting';
import {
  computeLayout,
  viewBoxFor,
  SCENE_UNITS,
  type Layout,
} from './scene/layout';

/* ----------------------------------------------------------------- setup */

const canvas = document.getElementById('snow') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: true })!;
const scene = document.getElementById('scene') as unknown as SVGSVGElement;
const doc = document.getElementById('doc') as HTMLDivElement;
const cloud = document.getElementById('cloud') as HTMLDivElement;
const band = document.getElementById('band') as HTMLDivElement;
const root = document.documentElement;

const world = new World();
const theme = new Theme();
let layout: Layout = computeLayout(window.innerWidth, window.innerHeight);

if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  tuning.density = 0.3;
  tuning.wind = 0;
}
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

/* ------------------------------------------------------------- paisagem */

/** PRNG estavel: a paisagem nao pode se reembaralhar a cada resize */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOUSE_ZONE: [number, number] = [540, 1360];

/**
 * A largura extra das telas grandes e preenchida SO com arvores e pinheiros:
 * uma segunda casa roubaria o ponto focal da cena.
 */
function populateScenery(): void {
  const pines = document.getElementById('pines')!;
  const trees = document.getElementById('trees')!;
  const r = rng(20261224);
  const NS = 'http://www.w3.org/2000/svg';

  const add = (parent: Element, href: string, x: number, s: number) => {
    const u = document.createElementNS(NS, 'use');
    u.setAttribute('href', href);
    u.setAttribute('transform', `translate(${x.toFixed(0)} ${SCENE_UNITS}) scale(${s.toFixed(2)})`);
    parent.appendChild(u);
  };

  for (let x = -3200; x < 5200; x += 118 + r() * 60) {
    if (x > 600 && x < 1340) continue;
    add(pines, '#pine', x, 0.82 + r() * 0.42);
  }
  for (let x = -3100; x < 5200; x += 300 + r() * 220) {
    if (x > HOUSE_ZONE[0] && x < HOUSE_ZONE[1]) continue;
    add(trees, '#tree', x, 0.68 + r() * 0.42);
  }
}

function seedStars(): void {
  const g = document.getElementById('stars')!;
  const NS = 'http://www.w3.org/2000/svg';
  const r = rng(77001);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 160; i++) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', (-3200 + r() * 8400).toFixed(0));
    c.setAttribute('cy', (20 + r() * 560).toFixed(0));
    c.setAttribute('r', (1 + r() * 2.4).toFixed(1));
    c.setAttribute('opacity', (0.35 + r() * 0.6).toFixed(2));
    frag.appendChild(c);
  }
  g.appendChild(frag);
}

/* --------------------------------------------------------------- tamanho */

function resize(): void {
  layout = computeLayout(window.innerWidth, window.innerHeight);
  const l = layout;

  doc.style.height = `${l.docH}px`;
  root.style.setProperty('--horizon-pct', `${((l.horizonY / l.docH) * 100).toFixed(2)}%`);
  root.style.setProperty('--band-h', `${l.bandH}px`);

  scene.style.top = `${l.sceneTop}px`;
  scene.style.height = `${l.sceneH}px`;
  scene.setAttribute('viewBox', viewBoxFor(l));

  cloud.style.top = `${l.cloudY}px`;
  band.style.top = `${l.horizonY}px`;
  band.style.height = `${l.bandH}px`;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(l.vw * dpr);
  canvas.height = Math.round(l.vh * dpr);
  canvas.style.width = `${l.vw}px`;
  canvas.style.height = `${l.vh}px`;

  world.resize(l);

  // a nuvem é uma das fontes de neve
  world.flakes.cloud = {
    x: l.vw / 2,
    y: cloud.offsetTop + cloud.offsetHeight * 0.74,
    w: cloud.offsetWidth,
  };
}

function maxScroll(): number {
  return Math.max(0, layout.docH - layout.vh);
}

/* ------------------------------------------------------------------ loop */

const STEP = 1 / 120;
let acc = 0;
let last = performance.now();
let running = true;
const dprOf = () => Math.min(2, window.devicePixelRatio || 1);

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!running) {
    last = now;
    return;
  }

  acc += Math.min((now - last) / 1000, 0.25);
  last = now;

  let guard = 0;
  while (acc >= STEP && guard++ < 16) {
    world.tick(STEP);
    acc -= STEP;
  }

  world.roof.applyCss(root);

  // o canvas e fixo na janela; deslocar o contexto faz a simulacao viver
  // em coordenadas de documento sem saber que existe rolagem
  const sy = window.scrollY;
  const d = dprOf();
  ctx.setTransform(d, 0, 0, d, 0, -sy * d);
  draw(ctx, world, theme.palette, sy, layout.vh);
}

document.addEventListener('visibilitychange', () => {
  running = !document.hidden;
  last = performance.now();
  acc = 0;
});

/* -------------------------------------------------------- nome e rolagem */

const form = document.getElementById('name-form') as HTMLFormElement;
const input = document.getElementById('name-input') as HTMLInputElement;
const hint = document.getElementById('hint') as HTMLParagraphElement;

input.maxLength = MAX_NAME;

// a saudação acompanha a digitação: não há "enviar", só descer para a neve
input.addEventListener('input', () => {
  const name = sanitize(input.value);
  renderGreeting(name);
  saveName(name);
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  input.blur();
  window.scrollTo({ top: maxScroll(), behavior: 'smooth' });
});

/* ---------------------------------------------------------------- botoes */

document.getElementById('theme-toggle')!.addEventListener('click', () => theme.toggle());
document.getElementById('melt')!.addEventListener('click', () => world.meltNow());

// a dica so aparece quando a neve aparece: la em cima, na nuvem, ela nao faz
// sentido nenhum
let hintTimer = 0;
let hintShown = false;
hint.classList.add('gone');

function maybeShowHint(): void {
  if (hintShown || window.scrollY < maxScroll() * 0.55) return;
  hintShown = true;
  hint.classList.remove('gone');
  hintTimer = window.setTimeout(() => hint.classList.add('gone'), 16_000);
}

function dismissHint(): void {
  clearTimeout(hintTimer);
  hintShown = true;
  hint.classList.add('gone');
}

window.addEventListener('scroll', maybeShowHint, { passive: true });

/* ------------------------------------------------------------------ boot */

populateScenery();
seedStars();
theme.start();
resize();

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));

attachPointer(canvas, world, dismissHint);

const stored = loadName();
input.value = stored;
renderGreeting(stored);
// quem ainda nao deu o nome comeca na nuvem; quem ja deu, na neve.
// repetido num rAF porque o Chrome restaura a rolagem DEPOIS de um modulo
// deferido rodar, e sobrescreveria a posicao escolhida aqui
const startAt = () => window.scrollTo(0, stored ? maxScroll() : 0);
startAt();
requestAnimationFrame(() => {
  startAt();
  maybeShowHint();
});

requestAnimationFrame(frame);

// gancho de depuracao: no console, `__world.tuning` ajusta o feel ao vivo
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__world = { world, tuning, theme, layout: () => layout };
}
