/**
 * Geometria da pagina.
 *
 * A pagina e mais alta que a janela: uma sobra de ceu em cima, onde mora a
 * nuvem do nome, e embaixo a area jogavel seguida da faixa branca. Confirmar
 * o nome rola ate o cenario; rolar de volta pra cima traz a nuvem.
 *
 * Tudo em coordenadas de DOCUMENTO (px de CSS, a partir do topo da pagina).
 * O canvas fica fixo na janela e so desloca o contexto por -scrollY, entao a
 * simulacao nunca precisa saber que existe rolagem.
 */

export interface Layout {
  vw: number;
  vh: number;
  /** altura total rolavel */
  docH: number;
  /** sobra de ceu acima da janela = rolagem maxima */
  cloudH: number;
  /** faixa branca do "Feliz Natal": ALTURA FIXA, nao cresce com a tela */
  bandH: number;
  /** linha do horizonte, em coordenadas de documento */
  horizonY: number;
  /** o SVG do cenario */
  sceneTop: number;
  sceneH: number;
  /** escala do SVG: unidades do viewBox -> px */
  sceneScale: number;
  /** y da nuvem */
  cloudY: number;
}

/** altura do cenario em unidades de viewBox */
export const SCENE_UNITS = 900;
/** x do centro da casa, em unidades de viewBox */
export const SCENE_CX = 760;

export function computeLayout(vw: number, vh: number): Layout {
  // a faixa tem altura fixa: numa tela grande a sobra toda vira area de brincar
  const bandH = clamp(vh * 0.22, 172, 250);

  // o cenario cresce com a tela, mas com teto — senao a casa engole o monitor
  const sceneH = clamp(vh * 0.55, 300, 820);

  const cloudH = clamp(vh * 0.46, 250, 460);
  const docH = vh + cloudH;
  const horizonY = docH - bandH;

  return {
    vw,
    vh,
    docH,
    cloudH,
    bandH,
    horizonY,
    sceneTop: horizonY - sceneH,
    sceneH,
    sceneScale: sceneH / SCENE_UNITS,
    cloudY: clamp(vh * 0.17, 90, 220),
  };
}

/** viewBox que mantem a escala vertical fixa e alarga nas laterais */
export function viewBoxFor(l: Layout): string {
  const vw = SCENE_UNITS * (l.vw / l.sceneH);
  return `${SCENE_CX - vw / 2} 0 ${vw} ${SCENE_UNITS}`;
}

/** unidade do viewBox -> y de documento */
export function svgToDocY(l: Layout, y: number): number {
  return l.sceneTop + y * l.sceneScale;
}

/** unidade do viewBox -> x de documento */
export function svgToDocX(l: Layout, x: number): number {
  return l.vw / 2 + (x - SCENE_CX) * l.sceneScale;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
