/**
 * Dia / noite.
 *
 * O CSS cuida de tudo que e DOM e SVG (variaveis em :root e html.night).
 * Aqui ficam so as cores que o canvas precisa e a regra do horario.
 */

export interface Palette {
  snowTop: string;
  snowBottom: string;
  ballLight: string;
  ballMid: string;
  ballDark: string;
  ballLine: string;
  flake: string;
  coal: string;
  carrot: string;
  /** aresta tênue; vazio à noite, onde o contraste já basta */
  ballEdge: string;
  scarf: string;
  scarfDark: string;
  twig: string;
}

const DAY: Palette = {
  snowTop: '#ffffff',
  snowBottom: '#eef4fa',
  ballLight: '#ffffff',
  ballMid: '#f6f9fd',
  ballDark: '#dbe6f1',
  ballLine: '#c8d7e6',
  flake: '#ffffff',
  coal: '#3c4756',
  carrot: '#f08b35',
  ballEdge: 'rgba(188, 206, 226, 0.75)',
  scarf: '#bf2238',
  scarfDark: '#991a2c',
  twig: '#8e4a3e',
};

const NIGHT: Palette = {
  snowTop: '#eaf0fc',
  snowBottom: '#cedbf0',
  ballLight: '#eef3fd',
  ballMid: '#e2eaf8',
  ballDark: '#b9c8e2',
  ballLine: '#a3b5d4',
  flake: '#f2f6ff',
  coal: '#20293a',
  carrot: '#d9742c',
  ballEdge: '',
  scarf: '#9e1d30',
  scarfDark: '#7a1424',
  twig: '#5b3a35',
};

/** noite entre 18:30 e 06:30, pelo relogio local do dispositivo */
export const NIGHT_START = 18 * 60 + 30;
export const NIGHT_END = 6 * 60 + 30;

export function isNightAt(d: Date = new Date()): boolean {
  const m = d.getHours() * 60 + d.getMinutes();
  return m >= NIGHT_START || m < NIGHT_END;
}

export type Mode = 'auto' | 'day' | 'night';

export class Theme {
  mode: Mode = 'auto';
  night = false;
  palette: Palette = DAY;

  private onChange: (() => void) | null = null;
  private timer = 0;
  private applied = false;

  start(onChange?: () => void): void {
    this.onChange = onChange ?? null;
    this.apply();
    // reavalia de minuto em minuto; barato e evita depender de setTimeout longo
    this.timer = window.setInterval(() => {
      if (this.mode === 'auto') this.apply();
    }, 30_000);
  }

  stop(): void {
    clearInterval(this.timer);
  }

  /** alterna manualmente; volta para 'auto' quando coincide com o horario */
  toggle(): void {
    const next = !this.night;
    this.mode = next === isNightAt() ? 'auto' : next ? 'night' : 'day';
    this.apply();
  }

  private apply(): void {
    const night = this.mode === 'auto' ? isNightAt() : this.mode === 'night';
    const changed = night !== this.night || !this.applied;

    if (!changed) return;
    this.applied = true;
    this.night = night;
    this.palette = night ? NIGHT : DAY;
    document.documentElement.classList.toggle('night', night);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', night ? '#070f26' : '#8fbfe4');

    this.onChange?.();
  }
}
