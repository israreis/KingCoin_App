const PASTA = '/avatars/';

/**
 * O perfil guarda só o caminho da foto no bucket privado (ex.: "<id>/avatar-123.jpg").
 * Contas antigas guardavam o link público completo: dele também sai o caminho.
 * Devolve `null` quando não há foto ou o valor não é reconhecido.
 */
export function caminhoDaFoto(valor: string | null): string | null {
  if (!valor) return null;
  let caminho = valor;
  if (valor.startsWith('http')) {
    const inicio = valor.indexOf(PASTA);
    if (inicio < 0) return null;
    caminho = valor.slice(inicio + PASTA.length);
  }
  return caminho.split('?')[0] || null;
}
