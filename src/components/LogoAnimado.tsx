import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import { DRIVER_NATIVO } from '@/lib/layout';

const COR_LOGO = '#23b785';
const PROPORCAO = 923.28 / 809.29;
const VIEWBOX = '0 0 809.29 923.28';

const COROA =
  '809.29 113.99 809.29 171.76 541.81 323.52 540.32 599.76 404.64 677.58 268.94 599.76 267.48 323.52 0 171.76 0 113.99 113.99 0 227.99 113.99 290.65 113.99 404.64 0 518.64 113.99 581.3 113.99 695.29 0 809.29 113.99';
const ESQUERDA = '156.26 669.57 347.34 781.62 347.34 923.28 0 923.28 0 301.67 154.35 391.44 156.26 669.57';
const DIREITA = '654.93 391.44 809.28 301.67 809.28 923.28 461.94 923.28 461.94 781.62 653.02 669.57 654.93 391.44';

function Peca({ pontos, largura, altura, estilo }: { pontos: string; largura: number; altura: number; estilo: object }) {
  return (
    <Animated.View style={[StyleSheet.absoluteFill, estilo]}>
      <Svg width={largura} height={altura} viewBox={VIEWBOX}>
        <Polygon points={pontos} fill={COR_LOGO} />
      </Svg>
    </Animated.View>
  );
}

/**
 * Logo do KingCoin animado: a coroa "quica" sobre as duas colunas, que se comprimem no
 * impacto, em loop. Usado na abertura do app e enquanto uma tela carrega os dados.
 */
export function LogoAnimado({ largura = 120 }: { largura?: number }) {
  const altura = largura * PROPORCAO;
  const ciclo = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const laco = Animated.loop(
      Animated.sequence([
        Animated.timing(ciclo, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: DRIVER_NATIVO,
        }),
        Animated.timing(ciclo, {
          toValue: 0,
          duration: 520,
          easing: Easing.bounce,
          useNativeDriver: DRIVER_NATIVO,
        }),
        Animated.delay(160),
      ]),
    );
    laco.start();
    return () => laco.stop();
  }, [ciclo]);

  const coroa = {
    transform: [
      { translateY: ciclo.interpolate({ inputRange: [0, 1], outputRange: [0, -altura * 0.16] }) },
      { rotate: ciclo.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] }) },
    ],
  };
  const coluna = (lado: 1 | -1) => ({
    transform: [
      { translateX: ciclo.interpolate({ inputRange: [0, 1], outputRange: [0, lado * largura * 0.04] }) },
      // Encolhe mantendo a base no chão (a escala é feita a partir do centro).
      { translateY: ciclo.interpolate({ inputRange: [0, 1], outputRange: [0, altura * 0.03] }) },
      { scaleY: ciclo.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] }) },
    ],
  });

  return (
    <Animated.View style={{ width: largura, height: altura }} accessibilityRole="progressbar" accessibilityLabel="Carregando">
      <Peca pontos={ESQUERDA} largura={largura} altura={altura} estilo={coluna(-1)} />
      <Peca pontos={DIREITA} largura={largura} altura={altura} estilo={coluna(1)} />
      <Peca pontos={COROA} largura={largura} altura={altura} estilo={coroa} />
    </Animated.View>
  );
}
