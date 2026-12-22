import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import AlterarSenha from '../../app/(app)/alterar-senha';
import { supabase } from '@/lib/supabase';

let mockProvedores = ['email'];
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: { user: { email: 'a@b.com', app_metadata: { providers: mockProvedores } } } }),
}));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { signInWithOtp: jest.fn(), verifyOtp: jest.fn(), signInWithPassword: jest.fn(), updateUser: jest.fn() },
  },
}));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;
const NOVA = 'NovaSenha@2026';

beforeEach(() => {
  mockProvedores = ['email'];
  Object.values(auth).forEach((f) => f.mockReset().mockResolvedValue({ error: null }));
});

/** Digita no campo de número `i` da tela (na ordem em que aparecem). */
async function digitar(i: number, texto: string) {
  const campos = screen.container.queryAll((n) => n.type === 'TextInput');
  await fireEvent.changeText(campos[i], texto);
}

async function ateASenha() {
  await render(<AlterarSenha />);
  await fireEvent.press(screen.getByText('Enviar código'));
  await waitFor(() => screen.getByText('Validar código'));
  expect(screen.queryByText(/^Nova senha/)).toBeNull();
  await digitar(0, '123456');
  await fireEvent.press(screen.getByText('Validar código'));
}

describe('Alterar senha', () => {
  it('código inválido não mostra os campos de senha', async () => {
    auth.verifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid' } });
    await ateASenha();
    await waitFor(() => screen.getByText('Código inválido ou expirado. Peça um novo código.'));
    expect(screen.queryByText(/^Nova senha/)).toBeNull();
  });

  it('senha atual errada não grava', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    await ateASenha();
    await waitFor(() => screen.getByText(/^Senha atual/));
    await digitar(0, 'errada');
    await digitar(1, NOVA);
    await digitar(2, NOVA);
    await fireEvent.press(screen.getByText('Salvar'));
    await waitFor(() => screen.getByText('Senha atual incorreta.'));
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('só grava com tudo válido', async () => {
    await ateASenha();
    await waitFor(() => screen.getByText(/^Senha atual/));
    await digitar(0, 'Antiga@2025');
    await digitar(1, NOVA);
    await digitar(2, 'diferente');
    await fireEvent.press(screen.getByText('Salvar'));
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    await digitar(2, NOVA);
    await fireEvent.press(screen.getByText('Salvar'));
    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ password: NOVA }));
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.com', password: 'Antiga@2025' });
  });

  it('conta só do Google não pede senha atual', async () => {
    mockProvedores = ['google'];
    await ateASenha();
    await waitFor(() => screen.getByText(/^Nova senha/));
    expect(screen.queryByText(/^Senha atual/)).toBeNull();
  });
});
