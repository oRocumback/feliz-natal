/**
 * Mundo da simulacao. Nao conhece canvas nem DOM: so numeros, em
 * coordenadas de DOCUMENTO (px de CSS a partir do topo da pagina).
 */

import { Heightfield } from './heightfield';
import { Flakes } from './flakes';
import { Roof, HOUSE_OX, HOUSE_OY, HOUSE_SCALE } from './roof';
import { SCENE_CX, type Layout } from '../scene/layout';

export interface Ball {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  /** encostou no chao e esta rolando */
  grounded: boolean;
  /** usado para o crescimento depender da distancia, nao do tempo */
  prevX: number;
  /**
   * Foi ARREMESSADA (solta com forca), e nao apenas pousada. Vale para o voo
   * inteiro: o atrito freia a bola no caminho, entao julgar pela velocidade
   * no impacto fazia o estrago depender da distancia ate o alvo — o mesmo
   * arremesso quebrava de perto e nao quebrava de longe.
   */
  thrown: boolean;
}

export interface Stack {
  x: number;
  /** y do CENTRO da bola de baixo — fixo desde que foi criada.
   *  O boneco nao sobe com a neve: a neve e que o cobre. */
  baseY: number;
  balls: Ball[];
  /** 0..1, animacao de aparecimento das decoracoes */
  dress: number;
  /** quantas bolas tinha da ultima vez, para reiniciar a animacao */
  dressed: number;
}

export interface Clump {
  x: number;
  y: number;
  vy: number;
  r: number;
  area: number;
}

export const MAX_BALLS = 3;
/** a bola de cima pode ter ate 110% da de baixo; acima disso o boneco cai */
export const STACK_RATIO = 1.1;
/** duracao do assentamento da neve, em segundos */
export const SETTLE_SECS = 3.5;

/** Os numeros que definem o "feel". Mexer aqui é 90% do ajuste do jogo. */
export const tuning = {
  /** altura inicial da neve, fracao da altura do cenario */
  seed: 0.14,
  /** teto de acumulacao: alto de proposito, passa do telhado */
  cap: 0.95,
  /** media que dispara o assentamento automatico */
  autoReset: 0.8,
  /** px de altura media ganhos por segundo (antes da desaceleracao) */
  snowfall: 2.4,
  /** raio minimo/maximo da bola, fracao da altura do cenario */
  minR: 0.022,
  /** sem teto: a bola so para de crescer quando acaba a neve */
  maxR: Infinity,
  /** quanto a bola afunda na neve (fracao do raio) */
  sink: 0.26,
  /** largura do rastro cavado (fracao do raio) */
  bite: 0.82,
  /**
   * Fracao da neve arrastada que vira volume de bola. Rolando, a bola leva a
   * COLUNA INTEIRA do caminho, entao `dr/dx = h*grow / (2*pi*r)`: rapido
   * enquanto pequena, desacelerando sozinha.
   */
  grow: 0.42,
  /** sobreposicao ao empilhar */
  overlap: 0.88,
  /** gravidade, em alturas de cenario por segundo ao quadrado */
  gravity: 3.4,
  /** atrito de rolamento (1/s) */
  friction: 1.05,
  /** impacto acima disto desmancha o alvo, em alturas de cenario por segundo */
  shatter: 0.85,
  /** quanto da neve volta ao chao quando uma bola desmancha */
  giveBack: 0.6,
  density: 1,
  wind: 7,
};

export class World {
  field = new Heightfield();
  flakes = new Flakes();
  roof = new Roof();

  stacks: Stack[] = [];
  held: Ball | null = null;
  flying: Ball[] = [];
  clumps: Clump[] = [];

  width = 0;
  docH = 0;
  sceneH = 0;
  sceneTop = 0;
  sceneScale = 1;
  horizonY = 0;

  minR = 10;
  maxR = 90;
  gravity = 2000;
  shatterSpeed = 900;

  time = 0;
  /** segundos restantes de assentamento; os bonecos nunca sao tocados */
  settling = 0;
  interacted = false;

  // ------------------------------------------------------------ geometria

  resize(l: Layout): void {
    const prevW = this.width;
    const prevScene = this.sceneH;
    const prevHorizon = this.horizonY;

    this.width = l.vw;
    this.docH = l.docH;
    this.sceneH = l.sceneH;
    this.sceneTop = l.sceneTop;
    this.sceneScale = l.sceneScale;
    this.horizonY = l.horizonY;

    this.minR = l.sceneH * tuning.minR;
    this.maxR = l.sceneH * tuning.maxR;
    this.gravity = l.sceneH * tuning.gravity;
    this.shatterSpeed = l.sceneH * tuning.shatter;

    this.field.resize(
      l.vw,
      l.horizonY,
      l.sceneH * tuning.cap,
      l.sceneH * tuning.seed,
    );
    this.flakes.resize(l.vw, l.docH, tuning.density);

    if (prevW > 0 && prevScene > 0) {
      const kx = l.vw / prevW;
      const ks = l.sceneH / prevScene;
      for (const s of this.stacks) {
        s.x = clamp(s.x * kx, 20, l.vw - 20);
        // o boneco acompanha o horizonte, mantendo o quanto estava enterrado
        s.baseY = l.horizonY - (prevHorizon - s.baseY) * ks;
        for (const b of s.balls) b.r *= ks;
      }
    }
  }

  // ----------------------------------------------------------------- tick

  tick(dt: number): void {
    this.time += dt;

    if (this.settling > 0) {
      this.settling = Math.max(0, this.settling - dt);
      this.field.settleStep(dt);
    } else {
      this.field.snowfall(tuning.snowfall, dt);
      if (this.field.mean() > this.sceneH * tuning.autoReset) this.settling = SETTLE_SECS;
    }

    this.flakes.update(dt, this.time, this.field, tuning.wind);
    this.field.relax(dt);

    this.roof.update(dt, (e) => this.spawnClump(e.sx, e.sy, e.frac * e.capacity));
    this.updateClumps(dt);

    if (this.held) this.carry(dt);
    this.updateFlying(dt);
    this.layout(dt);
  }

  // ---------------------------------------------------------------- input

  /** devolve false se nao havia nada ali — quem chama usa isso para rolar a pagina */
  grab(x: number, y: number): boolean {
    for (let i = this.stacks.length - 1; i >= 0; i--) {
      const s = this.stacks[i];
      const top = s.balls[s.balls.length - 1];
      // enterrada na neve nao da para pegar: tem que desenterrar antes
      if (top.y - top.r > this.field.surfaceY(top.x)) continue;
      if (Math.hypot(x - top.x, y - top.y) > top.r * 1.1) continue;

      s.balls.pop();
      if (s.balls.length === 0) this.stacks.splice(i, 1);
      else s.dressed = -1;
      this.held = top;
      top.prevX = top.x;
      this.interacted = true;
      return true;
    }

    // neve nova, se o ponteiro esta na altura do chao
    if (y >= this.field.surfaceY(x) - this.minR * 2.5 && y < this.docH) {
      this.held = ball(x, this.field.surfaceY(x), this.minR);
      this.interacted = true;
      return true;
    }

    return false;
  }

  move(x: number, y: number): void {
    const b = this.held;
    if (!b) return;
    b.x = clamp(x, b.r * 0.5, this.width - b.r * 0.5);
    const rest = this.field.surfaceY(b.x) - b.r * (1 - tuning.sink);
    b.y = Math.min(y, rest);
  }

  release(vx: number, vy: number): void {
    const b = this.held;
    if (!b) return;
    this.held = null;
    b.vx = vx;
    b.vy = vy;
    b.grounded = false;
    b.thrown = Math.hypot(vx, vy) > this.shatterSpeed;
    this.flying.push(b);
  }

  meltNow(): void {
    this.settling = SETTLE_SECS;
  }

  clearStacks(): void {
    this.stacks.length = 0;
    this.flying.length = 0;
    this.held = null;
  }

  // -------------------------------------------------------------- interno

  /** bola na mao: segue o ponteiro, rola se encostar, raspa o que tocar */
  private carry(dt: number): void {
    const b = this.held!;
    const rest = this.field.surfaceY(b.x) - b.r * (1 - tuning.sink);
    if (b.y >= rest - 0.5) this.roll(b);
    else b.prevX = b.x;
    this.scrapeRoof(b, dt);
  }

  /**
   * Rola sobre a neve: so a FAIXA NOVA sob a borda de ataque alimenta o
   * crescimento. Cavar a pegada inteira a cada tick faria a bola engordar
   * parada, porque o relaxamento empurra neve de volta para o buraco.
   */
  private roll(b: Ball): void {
    const f = this.field;
    const surface = f.surfaceY(b.x);
    b.y = surface - b.r * (1 - tuning.sink);

    const target = f.baseY - (b.y + b.r);
    const half = b.r * tuning.bite;

    const dx = b.x - b.prevX;
    b.prevX = b.x;

    let area = 0;
    if (dx !== 0) {
      const lead = b.x + Math.sign(dx) * half;
      area = f.carveTo(Math.min(lead - dx, lead), Math.max(lead - dx, lead), target);
    }
    f.carveTo(b.x - half, b.x + half, target);

    this.growBy(b, area);
  }

  private growBy(b: Ball, area: number): void {
    if (area <= 0) return;
    b.r = Math.min(this.maxR, Math.sqrt(b.r * b.r + (area * tuning.grow) / Math.PI));
  }

  /** raspa a neve do telhado, do beiral e da chamine */
  private scrapeRoof(b: Ball, dt: number): void {
    const s = this.sceneScale * HOUSE_SCALE;
    if (s <= 0) return;
    const sx = SCENE_CX + (b.x - this.width / 2) / this.sceneScale;
    const sy = (b.y - this.sceneTop) / this.sceneScale;
    const hx = HOUSE_OX + (sx - HOUSE_OX) / HOUSE_SCALE;
    const hy = HOUSE_OY + (sy - HOUSE_OY) / HOUSE_SCALE;

    const got = this.roof.scrape(hx, hy, b.r / s, dt);
    if (got > 0) this.growBy(b, got * s * s);
  }

  private updateFlying(dt: number): void {
    const g = this.gravity;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const b = this.flying[i];

      const px = b.x;
      const py = b.y;

      if (!b.grounded) b.vy += g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < b.r) {
        b.x = b.r;
        b.vx = -b.vx * 0.4;
      } else if (b.x > this.width - b.r) {
        b.x = this.width - b.r;
        b.vx = -b.vx * 0.4;
      }

      this.scrapeRoof(b, dt);

      if (this.hitStack(b, px, py)) {
        this.flying.splice(i, 1);
        continue;
      }

      const rest = this.field.surfaceY(b.x) - b.r * (1 - tuning.sink);
      if (b.y >= rest) {
        b.y = rest;
        b.vy = 0;
        b.grounded = true;
      }

      if (b.grounded) {
        this.roll(b);
        b.vx -= b.vx * Math.min(1, tuning.friction * dt);
        if (Math.abs(b.vx) < this.sceneH * 0.03) {
          this.flying.splice(i, 1);
          this.settleBall(b);
        }
      } else {
        b.prevX = b.x;
      }
    }
  }

  /** colisao com um boneco. devolve true se a bola deixou de existir solta */
  /**
   * @param px,py posicao ANTES do passo. O teste e varrido (segmento, nao
   * ponto): a 120 Hz uma bola arremessada forte anda dezenas de px por tick e
   * atravessava alvos finos sem nunca se sobrepor a eles — era por isso que o
   * arremesso "as vezes" nao quebrava nada.
   */
  private hitStack(b: Ball, px: number, py: number): boolean {
    for (let si = this.stacks.length - 1; si >= 0; si--) {
      const s = this.stacks[si];
      for (let i = s.balls.length - 1; i >= 0; i--) {
        const t = s.balls[i];
        // bola soterrada nao colide: ela nem aparece na tela
        if (t.y - t.r > this.field.surfaceY(t.x)) continue;
        if (segDist(px, py, b.x, b.y, t.x, t.y) > b.r + t.r) continue;

        const speed = Math.hypot(b.vx, b.vy);

        // --- pancada: nao sobra bola inteira, nem do alvo nem a arremessada ---
        if (b.thrown || speed > this.shatterSpeed) {
          for (const gone of s.balls.splice(0)) this.dumpBall(gone);
          this.dumpBall(b);
          this.stacks.splice(si, 1);
          return true;
        }

        const isTop = i === s.balls.length - 1;
        const cameFromAbove = b.y < t.y;

        if (isTop && cameFromAbove) {
          if (b.r > t.r * STACK_RATIO) {
            // grande demais: o boneco nao aguenta
            for (const gone of s.balls.splice(0)) this.dumpBall(gone);
            this.stacks.splice(si, 1);
            this.settleBall(b);
            return true;
          }
          if (s.balls.length < MAX_BALLS) {
            s.balls.push(b);
            s.dressed = -1;
            return true;
          }
        }

        // nao encaixou: escorrega para o lado e continua caindo
        const dir = b.x >= t.x ? 1 : -1;
        b.x = t.x + dir * (b.r + t.r) * 1.02;
        b.vx = dir * Math.max(Math.abs(b.vx), this.sceneH * 0.2);
        b.vy *= 0.35;
        return false;
      }
    }
    return false;
  }

  /** a bola para e vira um boneco de uma bola so, no lugar onde parou */
  private settleBall(b: Ball): void {
    b.thrown = false;
    const near = this.nearestStack(b.x, (b.r + 10) * 1.1);
    if (near && near.balls.length < MAX_BALLS) {
      const top = near.balls[near.balls.length - 1];
      if (b.r <= top.r * STACK_RATIO) {
        near.balls.push(b);
        near.dressed = -1;
        return;
      }
    }
    b.vx = 0;
    b.vy = 0;
    b.grounded = true;
    const x = this.freeSpot(b);
    this.stacks.push({
      x,
      baseY: this.field.surfaceY(x) - b.r * (1 - tuning.sink),
      balls: [b],
      dress: 0,
      dressed: -1,
    });
  }

  private nearestStack(x: number, reach: number): Stack | null {
    let best: Stack | null = null;
    let bestD = reach;
    for (const s of this.stacks) {
      const d = Math.abs(x - s.x);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  /** desvia de bonecos existentes para duas pilhas nunca se sobreporem */
  private freeSpot(b: Ball): number {
    let x = b.x;
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (const s of this.stacks) {
        const min = (s.balls[0].r + b.r) * 0.95;
        const d = x - s.x;
        if (Math.abs(d) < min) {
          x = s.x + (d >= 0 ? min : -min);
          moved = true;
        }
      }
      if (!moved) break;
    }
    return clamp(x, b.r * 0.5, this.width - b.r * 0.5);
  }

  private dumpBall(b: Ball): void {
    const area = ((Math.PI * b.r * b.r) / tuning.grow) * tuning.giveBack;
    this.field.dump(b.x, area, b.r * 1.9);
  }

  // ------------------------------------------------------ neve do telhado

  private spawnClump(sceneX: number, sceneY: number, capacity: number): void {
    const s = this.sceneScale * HOUSE_SCALE;
    const x = this.width / 2 + (sceneX - SCENE_CX) * this.sceneScale;
    const y = this.sceneTop + sceneY * this.sceneScale;
    const area = capacity * s * s;

    const n = 3;
    for (let i = 0; i < n; i++) {
      this.clumps.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y + (Math.random() - 0.5) * 10,
        vy: 20 + Math.random() * 40,
        r: Math.max(2.5, Math.sqrt(area / n) * 0.1),
        area: area / n,
      });
    }
  }

  private updateClumps(dt: number): void {
    for (let i = this.clumps.length - 1; i >= 0; i--) {
      const c = this.clumps[i];
      c.vy += this.gravity * 0.35 * dt;
      c.y += c.vy * dt;
      if (c.y >= this.field.surfaceY(c.x)) {
        this.field.dump(c.x, c.area, c.r * 3 + 12);
        this.clumps.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- pilha

  private layout(dt: number): void {
    for (const s of this.stacks) {
      const base = s.balls[0];

      // A neve SUBINDO cobre o boneco: `baseY` nao acompanha, e ele some sob
      // a neve. A neve DESCENDO (assentamento, ou o jogador cavando ao lado)
      // tem que traze-lo junto, senao ele fica pendurado no ar. Ou seja:
      // `baseY` so anda para baixo, nunca para cima.
      const rest = this.field.surfaceY(s.x) - base.r * (1 - tuning.sink);
      if (rest > s.baseY) {
        s.baseY = Math.min(rest, s.baseY + this.sceneH * 1.4 * dt);
      }

      base.x = s.x;
      base.y = s.baseY;

      for (let i = 1; i < s.balls.length; i++) {
        const prev = s.balls[i - 1];
        const b = s.balls[i];
        b.x = s.x;
        b.y = prev.y - (prev.r + b.r) * tuning.overlap;
      }

      if (s.dressed !== s.balls.length) {
        s.dressed = s.balls.length;
        s.dress = 0;
      }
      if (s.balls.length >= 2 && s.dress < 1) {
        s.dress = Math.min(1, s.dress + dt * 2.6);
      }
    }
  }
}

function ball(x: number, y: number, r: number): Ball {
  return { x, y, r, vx: 0, vy: 0, grounded: true, prevX: x, thrown: false };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** distancia do centro (cx,cy) ao segmento (px,py)-(qx,qy) */
function segDist(
  px: number,
  py: number,
  qx: number,
  qy: number,
  cx: number,
  cy: number,
): number {
  const dx = qx - px;
  const dy = qy - py;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((cx - px) * dx + (cy - py) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px + dx * t - cx, py + dy * t - cy);
}
