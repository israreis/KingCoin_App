import { codigoErroSocial, salvarSessaoDaUrl, textoErroSocial } from '@/lib/oauth';
import { supabase } from '@/lib/supabase';

jest.mock('expo-apple-authentication', () => ({}));
jest.mock('expo-linking', () => ({}));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));
jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { exchangeCodeForSession: jest.fn(async () => ({ error: null })), setSession: jest.fn() } },
}));

const trocar = supabase.auth.exchangeCodeForSession as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe('salvarSessaoDaUrl', () => {
  it('troca o código pela sessão', async () => {
    await salvarSessaoDaUrl('kingcoin://auth/callback?code=abc-123#');
    expect(trocar).toHaveBeenCalledWith('abc-123');
  });

  it('recusa tokens prontos na URL', async () => {
    await expect(
      salvarSessaoDaUrl('kingcoin://auth/callback#access_token=a&refresh_token=b'),
    ).rejects.toThrow('O login não foi concluído');
    expect(trocar).not.toHaveBeenCalled();
    expect(supabase.auth.setSession).not.toHaveBeenCalled();
  });

  it.each(['?', '#'])('mostra o erro devolvido depois de %s', async (separador) => {
    await expect(
      salvarSessaoDaUrl(`kingcoin://auth/callback${separador}error=x&error_description=access_denied`),
    ).rejects.toThrow('Login cancelado.');
  });

  it('repassa a falha da troca', async () => {
    trocar.mockResolvedValueOnce({ error: { message: 'verifier inválido' } });
    await expect(salvarSessaoDaUrl('kingcoin://auth/callback?code=x')).rejects.toThrow('verifier inválido');
  });
});

describe('erro na URL do login', () => {
  it('só mostra textos do próprio app', () => {
    const generica = 'Não foi possível entrar. Tente novamente.';
    expect(textoErroSocial(codigoErroSocial('access_denied'))).toBe('Login cancelado.');
    expect(textoErroSocial('Conta bloqueada, envie o código para x@y.com')).toBe(generica);
    expect(textoErroSocial('constructor')).toBe(generica);
  });
});
