/**
 * Neve do telhado, do beiral e da chamine.
 *
 * Nao vale a pena dar um terreno deformavel completo a uma rampa inclinada de
 * 40px: cada peca e uma CAPSULA (segmento + meia-largura) com um preenchimento
 * 0..1. O SVG desenha a neve recortada por esse valor, de baixo para cima, que
 * e como neve de telhado some de verdade — escorrega pelo beiral e sobra na
 * cumeeira.
 *
 * Coordenadas aqui sao as do grupo da casa, ANTES da escala de HOUSE_SCALE.
 */

export const HOUSE_SCALE = 1.15;
export const HOUSE_OX = 760;
export const HOUSE_OY = 900;

/** coordenada da casa -> coordenada do viewBox do cenario */
export function houseToScene(x: number, y: number): [number, number] {
  return [
    HOUSE_OX + (x - HOUSE_OX) * HOUSE_SCALE,
    HOUSE_OY + (y - HOUSE_OY) * HOUSE_SCALE,
  ];
}

export interface Patch {
  cssVar: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** meia-largura da capsula */
  hw: number;
  /** area de neve quando cheio, em unidades da casa ao quadrado */
  capacity: number;
  fill: number;
  /** quanto do preenchimento volta por segundo */
  refill: number;
  /** segundos ate a proxima avalanche */
  timer: number;
}

export interface ShedEvent {
  /** ponto de origem, em coordenadas do viewBox do cenario */
  sx: number;
  sy: number;
  /** fracao do patch que escorregou */
  frac: number;
  capacity: number;
}

function patch(
  cssVar: string,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  hw: number,
  refill: number,
): Patch {
  const len = Math.hypot(bx - ax, by - ay);
  return {
    cssVar,
    ax,
    ay,
    bx,
    by,
    hw,
    capacity: len * hw * 2,
    fill: 1,
    refill,
    timer: 6 + Math.random() * 10,
  };
}

export class Roof {
  patches: Patch[] = [
    patch('--f-roof-l', 608, 536, 760, 164, 22, 1 / 70),
    patch('--f-roof-r', 760, 164, 912, 536, 22, 1 / 70),
    patch('--f-eave', 600, 512, 920, 512, 12, 1 / 55),
    patch('--f-chimney', 824, 138, 924, 138, 14, 1 / 85),
  ];

  /**
   * Avanca o tempo. A neve volta devagar e, de tempos em tempos, um pedaco
   * escorrega — o pedido era que ela nao ficasse la acumulada sem fazer nada.
   */
  update(dt: number, onShed: (e: ShedEvent) => void): void {
    for (const p of this.patches) {
      if (p.fill < 1) p.fill = Math.min(1, p.fill + p.refill * dt);

      p.timer -= dt;
      if (p.timer > 0) continue;
      p.timer = 9 + Math.random() * 12;

      if (p.fill < 0.34) continue;
      const frac = 0.12 + Math.random() * 0.16;
      p.fill = Math.max(0, p.fill - frac);

      // escorrega da metade de baixo da peca
      const t = 0.55 + Math.random() * 0.45;
      const hx = p.ax + (p.bx - p.ax) * t;
      const hy = p.ay + (p.by - p.ay) * t;
      const [sx, sy] = houseToScene(hx, hy);
      onShed({ sx, sy, frac, capacity: p.capacity });
    }
  }

  /**
   * A bola raspa o que estiver encostando. Devolve a area removida em
   * unidades da casa ao quadrado — quem chama converte para px de tela.
   */
  scrape(hx: number, hy: number, hr: number, dt: number): number {
    let area = 0;
    for (const p of this.patches) {
      if (p.fill <= 0.001) continue;

      // O recorte do SVG come a peca de baixo para cima, entao a neve que
      // sobra esta acima desta linha. O teste tem que usar a mesma regra,
      // senao da para raspar neve que o desenho ja nao mostra.
      const yTop = Math.min(p.ay, p.by) - p.hw;
      const yBot = Math.max(p.ay, p.by) + p.hw;
      if (hy - hr > yTop + (yBot - yTop) * p.fill) continue;

      const t = segClosest(hx, hy, p.ax, p.ay, p.bx, p.by);
      const cx = p.ax + (p.bx - p.ax) * t;
      const cy = p.ay + (p.by - p.ay) * t;
      if (Math.hypot(hx - cx, hy - cy) > hr + p.hw) continue;

      const take = Math.min(p.fill, dt * 0.85);
      p.fill -= take;
      area += take * p.capacity;
    }
    return area;
  }

  /** escreve os preenchimentos nas variaveis CSS que recortam o SVG */
  applyCss(root: HTMLElement): void {
    for (const p of this.patches) {
      root.style.setProperty(p.cssVar, p.fill.toFixed(3));
    }
  }

  reset(): void {
    for (const p of this.patches) p.fill = 1;
  }
}

/** parametro 0..1 do ponto do segmento mais proximo de (px,py) */
function segClosest(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return 0;
  const t = ((px - ax) * dx + (py - ay) * dy) / len2;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}
