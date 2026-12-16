import { caminhoDaFoto } from '@/lib/fotos';

describe('caminhoDaFoto', () => {
  it('usa o caminho salvo como está', () => {
    expect(caminhoDaFoto('u1/avatar-123.jpg')).toBe('u1/avatar-123.jpg');
  });

  it('tira o caminho do link público antigo, sem o ?v=', () => {
    expect(
      caminhoDaFoto('https://abc.supabase.co/storage/v1/object/public/avatars/u1/avatar.jpg?v=1700000000000'),
    ).toBe('u1/avatar.jpg');
  });

  it('sem foto, link desconhecido ou vazio dá null', () => {
    expect(caminhoDaFoto(null)).toBeNull();
    expect(caminhoDaFoto('')).toBeNull();
    expect(caminhoDaFoto('https://outro-site.com/foto.jpg')).toBeNull();
    expect(caminhoDaFoto('https://abc.supabase.co/storage/v1/object/public/avatars/')).toBeNull();
  });
});
