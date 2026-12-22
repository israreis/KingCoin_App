import { deveBloquear } from '@/lib/biometria';

jest.mock('expo-local-authentication', () => ({}));

describe('deveBloquear', () => {
  it.each([
    ['volta rápida', 5_000, 5_000, false],
    ['mais de 30 s', 31_000, 31_000, true],
    ['relógio atrasado', -3_600_000, 10_000, true],
    ['relógio ajustado para parecer rápido', 5_000, 3_600_000, true],
    ['contador parado com o aparelho dormindo', 3_600_000, 5_000, true],
  ])('%s', (_nome, relogio, contador, esperado) => {
    expect(deveBloquear(relogio, contador)).toBe(esperado);
  });
});
