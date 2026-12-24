/**
 * Traduz Pointer Events em intencoes do mundo.
 *
 * O canvas cobre a janela inteira e usa `touch-action: none`, senao o
 * navegador rouba o arrasto vertical para rolar a pagina. Em troca, quando o
 * toque NAO pega nada, nos mesmos rolamos a pagina — e assim o mesmo gesto
 * serve para levantar uma bola e para subir ate a nuvem.
 */

import type { World } from '../sim/world';

/** quanto do movimento recente vira arremesso */
const THROW_GAIN = 1;
/** janela de tempo usada para medir a velocidade de soltura */
const SAMPLE_MS = 90;

interface Sample {
  t: number;
  x: number;
  y: number;
}

export function attachPointer(
  canvas: HTMLCanvasElement,
  world: World,
  onFirstGrab?: () => void,
): void {
  let active = -1;
  let mode: 'ball' | 'scroll' = 'ball';
  let startClientY = 0;
  let startScroll = 0;
  const samples: Sample[] = [];

  const push = (x: number, y: number) => {
    const t = performance.now();
    samples.push({ t, x, y });
    while (samples.length > 2 && t - samples[0].t > SAMPLE_MS * 2) samples.shift();
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (active !== -1) return;
    const x = e.clientX;
    const y = e.clientY + window.scrollY;

    samples.length = 0;
    active = e.pointerId;
    canvas.setPointerCapture(e.pointerId);

    if (world.grab(x, y)) {
      mode = 'ball';
      push(x, y);
      canvas.classList.add('grabbing');
      onFirstGrab?.();
    } else {
      mode = 'scroll';
      startClientY = e.clientY;
      startScroll = window.scrollY;
    }
    e.preventDefault();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== active) return;

    if (mode === 'ball') {
      const x = e.clientX;
      const y = e.clientY + window.scrollY;
      world.move(x, y);
      push(x, y);
    } else {
      window.scrollTo(0, startScroll - (e.clientY - startClientY));
    }
  });

  const end = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = -1;

    if (mode === 'ball') {
      push(e.clientX, e.clientY + window.scrollY);
      const [vx, vy] = velocity(samples);
      world.release(vx, vy);
      canvas.classList.remove('grabbing');
    }

    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}

/** velocidade media da janela recente, em px/s */
function velocity(samples: Sample[]): [number, number] {
  if (samples.length < 2) return [0, 0];
  const last = samples[samples.length - 1];

  let first = samples[0];
  for (let i = samples.length - 1; i >= 0; i--) {
    first = samples[i];
    if (last.t - samples[i].t >= SAMPLE_MS) break;
  }

  const dt = (last.t - first.t) / 1000;
  if (dt < 0.004) return [0, 0];

  return [
    ((last.x - first.x) / dt) * THROW_GAIN,
    ((last.y - first.y) / dt) * THROW_GAIN,
  ];
}
