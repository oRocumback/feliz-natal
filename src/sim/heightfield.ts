/**
 * Campo de altura 1D — o terreno de neve.
 *
 * A neve acumulada NAO sao particulas paradas: e um array de alturas, uma
 * coluna a cada COL_W pixels, medida para cima a partir da linha do horizonte.
 */

export const COL_W = 3;

/** inclinacao maxima entre colunas vizinhas antes do talude desmoronar */
const TALUS = COL_W * 1.15;
/** fracao da diferenca transferida por passe de relaxamento */
const SLIDE = 0.28;

export class Heightfield {
  h = new Float32Array(0);
  private bias = new Float32Array(0);
  /** teto POR COLUNA: com teto unico a crista satura numa regua */
  private cap = new Float32Array(0);

  width = 0;
  /** y da linha do horizonte, em coordenadas de documento */
  baseY = 0;
  /** teto medio de acumulacao */
  maxH = 120;
  /** altura de repouso, para onde a neve assenta no reset */
  seedH = 20;

  private flip = false;

  resize(width: number, baseY: number, maxH: number, seedH: number): void {
    const cols = Math.max(2, Math.ceil(width / COL_W) + 1);
    const old = this.h;
    const oldCols = old.length;

    const next = new Float32Array(cols);
    this.bias = new Float32Array(cols);
    this.cap = new Float32Array(cols);

    for (let i = 0; i < cols; i++) {
      const x = i * COL_W;
      this.bias[i] =
        0.5 +
        0.26 * Math.sin(x * 0.0121) +
        0.15 * Math.sin(x * 0.0338 + 1.7) +
        0.09 * Math.sin(x * 0.0907 + 4.1);
      this.cap[i] = maxH * (0.74 + 0.46 * this.bias[i]);

      if (oldCols > 1) {
        const t = (i / (cols - 1)) * (oldCols - 1);
        const a = Math.floor(t);
        const b = Math.min(oldCols - 1, a + 1);
        next[i] = old[a] + (old[b] - old[a]) * (t - a);
      } else {
        next[i] = seedH * (0.55 + 0.9 * this.bias[i]);
      }
    }

    this.h = next;
    this.width = width;
    this.baseY = baseY;
    this.maxH = maxH;
    this.seedH = seedH;
  }

  private col(x: number): number {
    const i = Math.round(x / COL_W);
    return i < 0 ? 0 : i >= this.h.length ? this.h.length - 1 : i;
  }

  heightAt(x: number): number {
    const t = x / COL_W;
    const a = Math.max(0, Math.min(this.h.length - 1, Math.floor(t)));
    const b = Math.min(this.h.length - 1, a + 1);
    const f = Math.max(0, Math.min(1, t - a));
    return this.h[a] + (this.h[b] - this.h[a]) * f;
  }

  surfaceY(x: number): number {
    return this.baseY - this.heightAt(x);
  }

  mean(): number {
    const h = this.h;
    let s = 0;
    for (let i = 0; i < h.length; i++) s += h[i];
    return s / h.length;
  }

  addFlake(x: number, amount: number): void {
    const i = this.col(x);
    if (this.h[i] < this.cap[i]) this.h[i] += amount;
  }

  /** despeja uma AREA de neve em x, espalhada numa largura (bola desmanchada) */
  dump(x: number, area: number, spread: number): void {
    const a = this.col(x - spread);
    const b = this.col(x + spread);
    const n = b - a + 1;
    if (n <= 0) return;
    const per = area / (n * COL_W);
    for (let i = a; i <= b; i++) {
      // perfil de monte: mais no centro
      const t = n > 1 ? (i - a) / (n - 1) : 0.5;
      this.h[i] += per * 1.5 * Math.sin(Math.PI * t);
    }
  }

  /**
   * Nevasca de fundo, DESACELERANDO conforme enche.
   *
   * O fator `(1 - h/teto)^2` e o que impede a tela de lotar em um minuto: a
   * neve se aproxima do teto por assintota, entao os primeiros centimetros
   * vem rapido e os ultimos levam muito tempo.
   */
  snowfall(rate: number, dt: number): void {
    const h = this.h;
    const bias = this.bias;
    const cap = this.cap;
    for (let i = 0; i < h.length; i++) {
      const room = 1 - h[i] / cap[i];
      if (room <= 0) continue;
      h[i] += rate * dt * (0.45 + 1.1 * bias[i]) * room * room;
    }
  }

  /** assenta a neve de volta ao nivel de repouso; nao toca em bolas nem bonecos */
  settleStep(dt: number): boolean {
    const h = this.h;
    const k = Math.min(1, dt * 1.6);
    let done = true;
    for (let i = 0; i < h.length; i++) {
      const target = this.seedH * (0.55 + 0.9 * this.bias[i]);
      if (h[i] > target + 0.4) {
        h[i] += (target - h[i]) * k;
        done = false;
      }
    }
    return done;
  }

  /** rebaixa colunas entre x0 e x1 ate `target`; devolve a AREA removida */
  carveTo(x0: number, x1: number, target: number): number {
    const t = target < 0 ? 0 : target;
    const h = this.h;
    const a = this.col(x0);
    const b = this.col(x1);
    let area = 0;
    for (let i = a; i <= b; i++) {
      const d = h[i] - t;
      if (d > 0) {
        h[i] = t;
        area += d * COL_W;
      }
    }
    return area;
  }

  relax(dt: number): void {
    const h = this.h;
    const n = h.length;
    const k = Math.min(1, dt * 60) * SLIDE;

    for (let p = 0; p < 2; p++) {
      this.flip = !this.flip;
      if (this.flip) for (let i = 0; i < n - 1; i++) slide(h, i, i + 1, k);
      else for (let i = n - 2; i >= 0; i--) slide(h, i, i + 1, k);
    }
  }
}

function slide(h: Float32Array, i: number, j: number, k: number): void {
  const d = h[i] - h[j];
  if (d > TALUS) {
    const m = (d - TALUS) * 0.5 * k;
    h[i] -= m;
    h[j] += m;
  } else if (d < -TALUS) {
    const m = (-d - TALUS) * 0.5 * k;
    h[i] += m;
    h[j] -= m;
  }
}
