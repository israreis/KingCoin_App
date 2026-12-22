import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, Image, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import type { ModalProps } from 'react-native';

import { Botao } from '@/components/ui';

import { useTema } from './theme';

const CHAVE = 'kingcoin:biometria';
/** Tempo em segundo plano depois do qual o app volta a pedir biometria. */
const TEMPO_BLOQUEIO_MS = 30_000;

/**
 * Decide se volta a pedir biometria. O relógio do aparelho pode ser alterado por quem está com ele:
 * diferença negativa bloqueia, e o contador interno (que não muda com o relógio) também vale.
 */
export function deveBloquear(msRelogio: number, msContador: number): boolean {
  return msRelogio < 0 || msRelogio > TEMPO_BLOQUEIO_MS || msContador > TEMPO_BLOQUEIO_MS;
}

type BiometriaContexto = {
  ativada: boolean;
  bloqueado: boolean;
  /** App fora do primeiro plano com a biometria ligada: esconde a tela na lista de apps. */
  coberto: boolean;
  desbloquear: () => Promise<void>;
  definirAtivada: (valor: boolean) => Promise<void>;
};

const Contexto = createContext<BiometriaContexto>({
  ativada: false,
  bloqueado: false,
  coberto: false,
  desbloquear: async () => {},
  definirAtivada: async () => {},
});

export function BiometriaProvider({ children }: { children: ReactNode }) {
  const [ativada, setAtivada] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const ativadaRef = useRef(false);
  const [coberto, setCoberto] = useState(false);
  const saiuEm = useRef<{ relogio: number; contador: number } | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return; // sem biometria no navegador
    AsyncStorage.getItem(CHAVE)
      .then((valor) => {
        if (valor === '1') {
          ativadaRef.current = true;
          setAtivada(true);
          setBloqueado(true);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const assinatura = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') {
        const saida = saiuEm.current;
        const longe =
          saida !== null && deveBloquear(Date.now() - saida.relogio, performance.now() - saida.contador);
        if (ativadaRef.current && longe) setBloqueado(true);
        saiuEm.current = null;
        setCoberto(false);
        return;
      }
      if (estado === 'background') saiuEm.current = { relogio: Date.now(), contador: performance.now() };
      if (ativadaRef.current) setCoberto(true);
    });
    return () => assinatura.remove();
  }, []);

  const desbloquear = useCallback(async () => {
    const resultado = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Desbloquear o KingCoin',
      cancelLabel: 'Cancelar',
    });
    if (resultado.success) setBloqueado(false);
  }, []);

  const definirAtivada = useCallback(async (valor: boolean) => {
    if (valor) {
      const [temHardware, temCadastro] = await Promise.all([
        LocalAuthentication.hasHardwareAsync(),
        LocalAuthentication.isEnrolledAsync(),
      ]);
      if (!temHardware || !temCadastro) {
        throw new Error('Este aparelho não tem biometria (Face ID ou digital) cadastrada.');
      }
    }
    // Desligar também pede confirmação: senão, um minuto com o app aberto bastaria para tirar o bloqueio.
    const resultado = await LocalAuthentication.authenticateAsync({
      promptMessage: `Confirme para ${valor ? 'ativar' : 'desativar'} a biometria`,
    });
    if (!resultado.success) return;
    await AsyncStorage.setItem(CHAVE, valor ? '1' : '0');
    ativadaRef.current = valor;
    setAtivada(valor);
  }, []);

  const valor = useMemo(
    () => ({ ativada, bloqueado, coberto, desbloquear, definirAtivada }),
    [ativada, bloqueado, coberto, desbloquear, definirAtivada],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useBiometria(): BiometriaContexto {
  return useContext(Contexto);
}

/** Modal que some enquanto o app está bloqueado ou coberto (o nativo ficaria por cima do bloqueio). */
export function ModalProtegido({ visible, ...resto }: ModalProps) {
  const { bloqueado, coberto } = useBiometria();
  return <Modal visible={Boolean(visible) && !bloqueado && !coberto} {...resto} />;
}

/** Fundo liso com o logo, mostrado na lista de apps no lugar dos dados. */
export function TelaCoberta() {
  const { cores } = useTema();
  return (
    <View style={[StyleSheet.absoluteFill, estilos.tela, { backgroundColor: cores.fundo }]}>
      <Image source={require('../../assets/icon.png')} style={estilos.logo} resizeMode="contain" />
    </View>
  );
}

/** Cobre o app até a biometria ser confirmada. */
export function TelaBloqueio() {
  const { cores } = useTema();
  const { desbloquear } = useBiometria();

  useEffect(() => {
    desbloquear().catch(() => {});
  }, [desbloquear]);

  return (
    <View style={[StyleSheet.absoluteFill, estilos.tela, { backgroundColor: cores.fundo }]}>
      <Image source={require('../../assets/icon.png')} style={estilos.logo} resizeMode="contain" />
      <Text style={{ color: cores.texto, fontSize: 20, fontWeight: '700' }}>KingCoin bloqueado</Text>
      <Text style={{ color: cores.suave, textAlign: 'center' }}>
        Use o Face ID ou a digital para continuar.
      </Text>
      <View style={{ alignSelf: 'stretch' }}>
        <Botao texto="Desbloquear" icone="finger-print-outline" onPress={() => desbloquear().catch(() => {})} />
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  tela: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32, zIndex: 100 },
  logo: { width: 96, height: 96, marginBottom: 8 },
});
