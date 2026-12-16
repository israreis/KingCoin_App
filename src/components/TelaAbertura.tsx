import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet } from 'react-native';

import { DRIVER_NATIVO } from '@/lib/layout';
import { LogoAnimado } from './LogoAnimado';

/** Mesmas medidas da tela de abertura nativa (app.json), para a troca ser imperceptível. */
export const COR_FUNDO_ABERTURA = '#000805';
const LARGURA = 120;

/** Tempo mínimo na tela, para a animação não "piscar" quando o app abre muito rápido. */
const TEMPO_MINIMO = 1100;

// Mantém a abertura nativa até a animação estar pronta para assumir.
SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Tela de abertura: começa exatamente como a abertura nativa e mostra o logo animado
 * enquanto o app carrega. Quando fica pronto, o logo cresce e some, revelando o app.
 */
export function TelaAbertura({ pronto, onFim }: { pronto: boolean; onFim: () => void }) {
  const saida = useRef(new Animated.Value(0)).current;
  const [tempoMinimo, setTempoMinimo] = useState(false);

  useEffect(() => {
    const temporizador = setTimeout(() => setTempoMinimo(true), TEMPO_MINIMO);
    return () => clearTimeout(temporizador);
  }, []);

  useEffect(() => {
    if (!pronto || !tempoMinimo) return;
    Animated.timing(saida, {
      toValue: 1,
      duration: 380,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: DRIVER_NATIVO,
    }).start(() => onFim());
  }, [pronto, tempoMinimo, saida, onFim]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        estilos.fundo,
        { opacity: saida.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) },
      ]}
      // Esconde a abertura nativa só quando esta tela já está desenhada no mesmo lugar.
      onLayout={() => {
        if (Platform.OS !== 'web') SplashScreen.hideAsync().catch(() => {});
      }}
    >
      <Animated.View
        style={{ transform: [{ scale: saida.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }] }}
      >
        <LogoAnimado largura={LARGURA} />
      </Animated.View>
    </Animated.View>
  );
}

const estilos = StyleSheet.create({
  fundo: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 100,
    backgroundColor: COR_FUNDO_ABERTURA,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
