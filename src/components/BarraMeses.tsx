import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { isoParaData } from '@/lib/format';
import { mesAtual, somarMeses, textoMes } from '@/lib/periodos';
import { useTema } from '@/lib/theme';

import { vidro } from './vidro';

const MESES_POR_PAGINA = 3;

const nomeCompleto = (mes: string) =>
  isoParaData(`${mes}-01`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

/**
 * Mês escolhido no centro, com o anterior e o seguinte ao lado. As setas mostram
 * outros meses sem mudar a seleção. `valor` e `onChange` usam AAAA-MM.
 */
export function BarraMeses({
  valor,
  marcado = true,
  onChange,
}: {
  valor: string;
  /** Falso quando outro filtro de período está valendo. */
  marcado?: boolean;
  onChange: (mes: string) => void;
}) {
  const { cores } = useTema();
  const [centro, setCentro] = useState(valor);

  const seta = (passo: 1 | -1) => (
    <Pressable
      onPress={() => setCentro(somarMeses(centro, passo * MESES_POR_PAGINA))}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={passo < 0 ? 'Meses anteriores' : 'Meses seguintes'}
      style={(estado) => [estilos.seta, vidro(estado)]}
    >
      <Ionicons name={passo < 0 ? 'chevron-back' : 'chevron-forward'} size={20} color={cores.texto} />
    </Pressable>
  );

  return (
    <View style={estilos.linha}>
      {seta(-1)}
      {[-1, 0, 1].map((distancia) => {
        const mes = somarMeses(centro, distancia);
        const ativo = marcado && mes === valor;
        // O mês de hoje fica contornado para servir de referência ao navegar.
        const borda = ativo || mes === mesAtual() ? cores.primaria : cores.borda;
        return (
          <Pressable
            key={mes}
            onPress={() => {
              setCentro(mes);
              onChange(mes);
            }}
            accessibilityRole="button"
            accessibilityLabel={nomeCompleto(mes)}
            accessibilityState={{ selected: ativo }}
            style={(estado) => [
              estilos.mes,
              { backgroundColor: ativo ? cores.primaria : 'transparent', borderColor: borda },
              vidro(estado),
            ]}
          >
            <Text
              numberOfLines={1}
              style={{ color: ativo ? '#ffffff' : cores.texto, fontWeight: '600', fontSize: 13 }}
            >
              {textoMes(mes)}
            </Text>
          </Pressable>
        );
      })}
      {seta(1)}
    </View>
  );
}

const estilos = StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  seta: { padding: 8, borderRadius: 999 },
  mes: {
    flex: 1,
    maxWidth: 160,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
});
