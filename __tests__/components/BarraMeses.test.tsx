import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { BarraMeses } from '@/components/BarraMeses';

const aoMudar = jest.fn();

function Teste({ marcado = true }: { marcado?: boolean }) {
  const [mes, setMes] = useState('2026-12');
  return (
    <BarraMeses
      valor={mes}
      marcado={marcado}
      onChange={(novo) => {
        aoMudar(novo);
        setMes(novo);
      }}
    />
  );
}

beforeEach(() => {
  aoMudar.mockClear();
  jest.useFakeTimers({ now: new Date(2026, 11, 22), doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
});
afterEach(() => jest.useRealTimers());

const textos = () => screen.getAllByText(/^[A-Z][a-z]{2}( \d\d)?$/).map((t) => t.props.children);
const selecionados = () => screen.queryAllByRole('button', { selected: true });

describe('BarraMeses', () => {
  it('mostra o mês escolhido entre o anterior e o seguinte', async () => {
    await render(<Teste />);
    expect(textos()).toEqual(['Nov', 'Dez', 'Jan 27']);
    expect(selecionados()).toHaveLength(1);
  });

  it('tocar em um vizinho seleciona e centraliza', async () => {
    await render(<Teste />);
    await fireEvent.press(screen.getByText('Jan 27'));
    expect(aoMudar).toHaveBeenCalledWith('2027-01');
    expect(textos()).toEqual(['Dez', 'Jan 27', 'Fev 27']);
  });

  it('as setas mostram outros meses sem mudar a seleção', async () => {
    await render(<Teste />);
    await fireEvent.press(screen.getByLabelText('Meses seguintes'));
    expect(textos()).toEqual(['Fev 27', 'Mar 27', 'Abr 27']);
    expect(aoMudar).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Meses anteriores'));
    expect(textos()).toEqual(['Nov', 'Dez', 'Jan 27']);
  });

  it('não marca nenhum mês quando outro filtro está valendo', async () => {
    await render(<Teste marcado={false} />);
    expect(selecionados()).toHaveLength(0);
  });
});
