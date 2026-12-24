/**
 * Nome do usuario e a saudacao.
 *
 * Nao e login: nao ha conta, servidor nem sessao. E um campo de texto que
 * decide o que esta escrito na neve. Por isso o nome vive em localStorage e
 * a "tela 2" e a mesma pagina, com o overlay saindo por cima.
 */

const KEY = 'feliz-natal:nome';
export const MAX_NAME = 20;

/** O nome vai para a tela: trata como entrada hostil, sempre textContent. */
export function sanitize(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
}

export function loadName(): string {
  try {
    return sanitize(localStorage.getItem(KEY) ?? '');
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    if (name) localStorage.setItem(KEY, name);
    else localStorage.removeItem(KEY);
  } catch {
    /* modo privado / storage bloqueado: segue sem persistir */
  }
}

export function renderGreeting(name: string): void {
  const l1 = document.getElementById('greet-l1')!;
  const l2 = document.getElementById('greet-l2')!;

  if (name) {
    l1.textContent = 'Feliz Natal,';
    l2.textContent = `${name} !!!`;
    l2.removeAttribute('hidden');
    document.title = `Feliz Natal, ${name} !!!`;
  } else {
    l1.textContent = 'Feliz Natal !!!';
    l2.textContent = '';
    l2.setAttribute('hidden', '');
    document.title = 'Feliz Natal !!!';
  }
}
