/**
 * Renderizador. Le o mundo e pinta — nunca muta nada.
 *
 * A ordem importa: os bonecos vao ANTES do campo de neve, porque subindo a
 * neve tem que cobri-los. Quem estiver na mao ou no ar vai depois, por cima.
 */

import type { World, Stack, Ball } from '../sim/world';
import type { Palette } from '../theme';

/** passo de amostragem do campo, em px de tela */
const STEP = 4;

export function draw(
  ctx: CanvasRenderingContext2D,
  world: World,
  pal: Palette,
  scrollY: number,
  vh: number,
): void {
  const top = scrollY;
  const bottom = scrollY + vh;

  ctx.clearRect(0, top - 2, world.width, vh + 4);

  for (const s of world.stacks) drawStack(ctx, s, pal, top, bottom);

  drawField(ctx, world, pal);

  for (const b of world.flying) drawBall(ctx, b, pal);
  if (world.held) drawBall(ctx, world.held, pal);

  drawClumps(ctx, world, pal);
  drawFlakes(ctx, world, pal, top, bottom);
}

/* ------------------------------------------------------------------ neve */

function drawField(ctx: CanvasRenderingContext2D, w: World, pal: Palette): void {
  const f = w.field;
  const n = f.h.length;
  const base = w.horizonY;

  const g = ctx.createLinearGradient(0, base - f.maxH, 0, base + 10);
  g.addColorStop(0, pal.snowTop);
  g.addColorStop(1, pal.snowBottom);

  ctx.beginPath();
  ctx.moveTo(0, base + 14);

  // media de 7 colunas: suaviza so o desenho, nunca os dados da simulacao
  for (let x = 0; x <= w.width; x += STEP) {
    const i = Math.min(n - 1, Math.round(x / 3));
    let sum = 0;
    let cnt = 0;
    for (let k = -3; k <= 3; k++) {
      const j = i + k;
      if (j >= 0 && j < n) {
        sum += f.h[j];
        cnt++;
      }
    }
    ctx.lineTo(x, base - sum / cnt);
  }

  ctx.lineTo(w.width, base + 14);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
}

/* ------------------------------------------------------------------ bola */

function drawBall(ctx: CanvasRenderingContext2D, b: Ball, pal: Palette): void {
  const g = ctx.createRadialGradient(
    b.x - b.r * 0.34,
    b.y - b.r * 0.4,
    b.r * 0.06,
    b.x,
    b.y,
    b.r * 1.1,
  );
  g.addColorStop(0, pal.ballLight);
  g.addColorStop(0.6, pal.ballMid);
  g.addColorStop(1, pal.ballDark);

  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  // de dia, branco sobre céu claro some sem uma aresta muito tênue
  if (pal.ballEdge) {
    ctx.lineWidth = Math.max(1, b.r * 0.022);
    ctx.strokeStyle = pal.ballEdge;
    ctx.stroke();
  }
}

/* --------------------------------------------------------------- boneco */

function drawStack(
  ctx: CanvasRenderingContext2D,
  s: Stack,
  pal: Palette,
  top: number,
  bottom: number,
): void {
  const head = s.balls[s.balls.length - 1];
  if (head.y + head.r < top - 40 || s.baseY - head.r > bottom + 40) return;

  // os galhos saem de TRAS das bolas: assim a ponta de dentro fica escondida
  // e eles parecem espetados na neve, nao desenhados por cima dela
  if (s.balls.length >= 2 && s.dress > 0) drawArms(ctx, s, pal);

  for (const b of s.balls) drawBall(ctx, b, pal);

  if (s.balls.length >= 2 && s.dress > 0) drawDress(ctx, s, pal);
}

function drawArms(ctx: CanvasRenderingContext2D, s: Stack, pal: Palette): void {
  const body = s.balls[s.balls.length - 2];
  const t = easeOut(Math.min(1, s.dress));

  const shY = body.y - body.r * 0.2;
  ctx.save();
  ctx.globalAlpha = t;
  ctx.strokeStyle = pal.twig;
  ctx.lineWidth = Math.max(1.5, body.r * 0.062);
  ctx.lineCap = 'round';

  for (const dir of [-1, 1]) {
    const x0 = body.x + dir * body.r * 0.45;
    const x1 = body.x + dir * body.r * (0.45 + 1.15 * t);
    const y1 = shY - body.r * 0.3 * t;
    const mx = x0 + (x1 - x0) * 0.66;
    const my = shY + (y1 - shY) * 0.66;

    ctx.beginPath();
    ctx.moveTo(x0, shY);
    ctx.lineTo(x1, y1);
    ctx.moveTo(mx, my);
    ctx.lineTo(mx + dir * body.r * 0.2, my - body.r * 0.3 * t);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + dir * body.r * 0.16, y1 - body.r * 0.22 * t);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 2 bolas: olhos, nariz e maos.
 * 3 bolas: o mesmo + cachecol e tres botoes.
 */
function drawDress(ctx: CanvasRenderingContext2D, s: Stack, pal: Palette): void {
  const n = s.balls.length;
  const head = s.balls[n - 1];
  const body = s.balls[n - 2];
  const full = n >= 3;
  const t = easeOut(Math.min(1, s.dress));
  const r = head.r;

  ctx.save();
  ctx.globalAlpha = t;

  if (full) {
    // --- botoes, so no boneco de tres bolas ---
    ctx.fillStyle = pal.coal;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(body.x, body.y - body.r * 0.3 + i * body.r * 0.4, body.r * 0.075, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- cachecol: a largura vem da corda da CABECA naquela altura, para
    //     abracar o pescoco em vez de virar uma tabua atravessada ---
    const neckY = (head.y + head.r + (body.y - body.r)) / 2;
    const neckR =
      Math.sqrt(Math.max(r * r * 0.16, r * r - (neckY - head.y) ** 2)) * 1.1;

    ctx.fillStyle = pal.scarf;
    roundRect(ctx, head.x - neckR, neckY - r * 0.22, neckR * 2, r * 0.44, r * 0.18);
    ctx.fill();

    // a ponta cai pela LATERAL, fora da silhueta: no meio do peito ela lê
    // como gravata em vez de cachecol
    ctx.fillStyle = pal.scarfDark;
    ctx.save();
    ctx.translate(head.x + neckR * 0.78, neckY + r * 0.12);
    ctx.rotate(0.22);
    roundRect(ctx, -r * 0.15, 0, r * 0.3, r * 0.82 * t, r * 0.13);
    ctx.fill();
    ctx.restore();

    roundRect(ctx, head.x - neckR, neckY + r * 0.04, neckR * 2, r * 0.16, r * 0.07);
    ctx.fill();
  }

  // --- olhos: pequenos e juntos, na parte de cima da cabeca ---
  ctx.fillStyle = pal.coal;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(head.x + dir * r * 0.3, head.y - r * 0.24, r * 0.085, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- cenoura: curta, levemente para baixo ---
  ctx.beginPath();
  ctx.moveTo(head.x - r * 0.04, head.y - r * 0.02);
  ctx.lineTo(head.x + r * 0.58 * t, head.y + r * 0.14);
  ctx.lineTo(head.x - r * 0.04, head.y + r * 0.17);
  ctx.closePath();
  ctx.fillStyle = pal.carrot;
  ctx.fill();

  ctx.restore();
}

/* ---------------------------------------------------- neve que escorrega */

function drawClumps(ctx: CanvasRenderingContext2D, w: World, pal: Palette): void {
  if (w.clumps.length === 0) return;
  ctx.fillStyle = pal.snowTop;
  for (const c of w.clumps) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------------------------------------------------------------- flocos */

function drawFlakes(
  ctx: CanvasRenderingContext2D,
  w: World,
  pal: Palette,
  top: number,
  bottom: number,
): void {
  const f = w.flakes;
  ctx.fillStyle = pal.flake;
  let alpha = -1;
  for (let i = 0; i < f.n; i++) {
    const y = f.y[i];
    if (y < top - 6 || y > bottom + 6) continue;
    if (f.a[i] !== alpha) {
      alpha = f.a[i];
      ctx.globalAlpha = alpha;
    }
    ctx.beginPath();
    ctx.arc(f.x[i], y, f.r[i], 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/* ----------------------------------------------------------------- utils */

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
