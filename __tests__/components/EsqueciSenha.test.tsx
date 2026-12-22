import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import EsqueciSenha from '../../app/(auth)/forgot-password';
import { criarClienteTemporario, supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => {
  const auth = { resetPasswordForEmail: jest.fn(), verifyOtp: jest.fn(), updateUser: jest.fn(), getSession: jest.fn() };
  return { criarClienteTemporario: () => ({ auth }), supabase: { auth: { setSession: jest.fn() } } };
});

const temporario = criarClienteTemporario().auth as unknown as Record<string, jest.Mock>;
const entrar = supabase.auth.setSession as jest.Mock;
const SESSAO = { access_token: 'a', refresh_token: 'r' };
const NOVA = 'NovaSenha@2026';

beforeEach(() => {
  Object.values(temporario).forEach((f) => f.mockReset().mockResolvedValue({ error: null }));
  temporario.getSession.mockResolvedValue({ data: { session: SESSAO } });
  entrar.mockReset().mockResolvedValue({ error: null });
});

/** Digita no campo de número `i` da tela (na ordem em que aparecem). */
async function digitar(i: number, texto: string) {
  await fireEvent.changeText(screen.container.queryAll((n) => n.type === 'TextInput')[i], texto);
}

async function ateValidar() {
  await render(<EsqueciSenha />);
  await digitar(0, 'a@b.com');
  await fireEvent.press(screen.getByText('Enviar código'));
  await waitFor(() => screen.getByText('Validar código'));
  expect(screen.queryByText(/^Nova senha/)).toBeNull();
  await digitar(0, '123456');
  await fireEvent.press(screen.getByText('Validar código'));
}

describe('Esqueci minha senha', () => {
  it('código inválido não mostra os campos de senha', async () => {
    temporario.verifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid' } });
    await ateValidar();
    await waitFor(() => screen.getByText('Código inválido ou expirado. Peça um novo código.'));
    expect(screen.queryByText(/^Nova senha/)).toBeNull();
  });

  it('só entra no app depois de gravar a senha, sem pedir a atual', async () => {
    await ateValidar();
    await waitFor(() => screen.getByText(/^Nova senha/));
    expect(screen.queryByText(/^Senha atual/)).toBeNull();
    expect(entrar).not.toHaveBeenCalled();

    await digitar(0, NOVA);
    await digitar(1, 'diferente');
    await fireEvent.press(screen.getByText('Redefinir senha'));
    expect(temporario.updateUser).not.toHaveBeenCalled();

    await digitar(1, NOVA);
    await fireEvent.press(screen.getByText('Redefinir senha'));
    await waitFor(() => expect(entrar).toHaveBeenCalledWith(SESSAO));
    expect(temporario.updateUser).toHaveBeenCalledWith({ password: NOVA });
  });

  it('senha recusada pelo servidor não entra no app', async () => {
    temporario.updateUser.mockResolvedValue({ error: { message: 'New password should be different from the old password.' } });
    await ateValidar();
    await waitFor(() => screen.getByText(/^Nova senha/));
    await digitar(0, NOVA);
    await digitar(1, NOVA);
    await fireEvent.press(screen.getByText('Redefinir senha'));
    await waitFor(() => screen.getByText('A nova senha precisa ser diferente da anterior.'));
    expect(entrar).not.toHaveBeenCalled();
  });
});
