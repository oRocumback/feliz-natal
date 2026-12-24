/**
 * Flocos caindo — structure of arrays, pool de tamanho fixo.
 *
 * Parte deles nasce na borda de cima do ceu e parte sai DA NUVEM do nome:
 * ela é a fonte visível da neve, mas não a única, senão só acumularia um
 * monte embaixo dela e o resto da tela ficaria pelado.
 */

import type { Heightfield } from './heightfield';

/** quanto cada floco acrescenta na coluna onde pousa */
const FLAKE_VOLUME = 2.2;
/** fracao dos flocos que sai da nuvem */
const CLOUD_SHARE = 0.34;

export class Flakes {
  n = 0;
  x = new Float32Array(0);
  y = new Float32Array(0);
  vy = new Float32Array(0);
  r = new Float32Array(0);
  a = new Float32Array(0);
  sway = new Float32Array(0);
  phase = new Float32Array(0);

  private width = 0;
  private height = 0;

  /** area da nuvem, em coordenadas de documento */
  cloud = { x: 0, y: 0, w: 0 };

  resize(width: number, height: number, density: number): void {
    this.width = width;
    this.height = height;

    const target = Math.round(
      Math.max(70, Math.min(620, (width * height) / 4600)) * density,
    );
    if (target !== this.n) {
      this.n = target;
      this.x = new Float32Array(target);
      this.y = new Float32Array(target);
      this.vy = new Float32Array(target);
      this.r = new Float32Array(target);
      this.a = new Float32Array(target);
      this.sway = new Float32Array(target);
      this.phase = new Float32Array(target);
      for (let i = 0; i < target; i++) this.spawn(i, true);
    } else {
      for (let i = 0; i < target; i++) {
        if (this.x[i] > width) this.x[i] = Math.random() * width;
      }
    }
  }

  private spawn(i: number, anywhere: boolean): void {
    const depth = Math.random();
    const fromCloud = !anywhere && this.cloud.w > 0 && Math.random() < CLOUD_SHARE;

    if (fromCloud) {
      this.x[i] = this.cloud.x + (Math.random() - 0.5) * this.cloud.w * 0.9;
      this.y[i] = this.cloud.y + Math.random() * 14;
    } else {
      this.x[i] = Math.random() * this.width;
      this.y[i] = anywhere
        ? Math.random() * this.height
        : -20 - Math.random() * 140;
    }

    this.r[i] = 1.6 + depth * 3.4;
    this.vy[i] = 26 + depth * 54;
    this.a[i] = 0.45 + depth * 0.5;
    this.sway[i] = 0.5 + Math.random() * 1.1;
    this.phase[i] = Math.random() * Math.PI * 2;
  }

  update(dt: number, t: number, field: Heightfield, wind: number): void {
    const { x, y, vy, sway, phase, width } = this;
    for (let i = 0; i < this.n; i++) {
      y[i] += vy[i] * dt;
      x[i] += (Math.sin(t * sway[i] + phase[i]) * 16 + wind) * dt;

      if (x[i] < -10) x[i] += width + 20;
      else if (x[i] > width + 10) x[i] -= width + 20;

      if (y[i] >= field.surfaceY(x[i])) {
        field.addFlake(x[i], FLAKE_VOLUME);
        this.spawn(i, false);
      }
    }
  }
}
