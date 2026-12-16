import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Linking, Platform } from 'react-native';

import { Alert } from './alerta';

/** Para que a foto será usada: muda o texto do pedido e o consentimento é guardado por finalidade. */
export type FinalidadeFoto = 'perfil' | 'comprovante';

const CHAVE = 'kingcoin:consentimento:galeria:';

const TEXTOS: Record<FinalidadeFoto, string> = {
  perfil:
    'O KingCoin vai abrir sua galeria para você escolher a foto de perfil. Só a imagem escolhida é enviada. ' +
    'Ela fica salva na sua conta, em um endereço público que só o app usa para mostrar seu perfil. ' +
    'Você pode trocá-la quando quiser, e ela é apagada se você excluir a conta.',
  comprovante:
    'O KingCoin vai abrir sua galeria para você escolher a foto do comprovante. Só a imagem escolhida é enviada. ' +
    'Ela fica guardada de forma privada na sua conta, visível apenas para você, e é apagada junto com a movimentação ' +
    'ou se você excluir a conta.',
};

/** Pergunta com "Agora não" / "Permitir" e devolve a escolha. */
function perguntar(titulo: string, mensagem: string, confirmar: string): Promise<boolean> {
  return new Promise((resolver) => {
    Alert.alert(titulo, mensagem, [
      { text: 'Agora não', style: 'cancel', onPress: () => resolver(false) },
      { text: confirmar, onPress: () => resolver(true) },
    ]);
  });
}

async function jaConsentiu(finalidade: FinalidadeFoto): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(CHAVE + finalidade)) === 'sim';
  } catch {
    return false;
  }
}

/**
 * Pede o consentimento antes de abrir a galeria (uma vez por finalidade; a escolha fica
 * guardada no aparelho) e, no celular, a permissão do sistema. Devolve `false` se a pessoa
 * não permitir: quem chamou só desiste, sem mostrar erro.
 */
export async function pedirAcessoGaleria(finalidade: FinalidadeFoto): Promise<boolean> {
  if (!(await jaConsentiu(finalidade))) {
    const aceitou = await perguntar('Acessar suas fotos', TEXTOS[finalidade], 'Permitir');
    if (!aceitou) return false;
    await AsyncStorage.setItem(CHAVE + finalidade, 'sim').catch(() => undefined);
  }

  // No navegador quem escolhe o arquivo é o próprio seletor do sistema: não há permissão.
  if (Platform.OS === 'web') return true;

  const atual = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (atual.granted) return true;

  const pedido = atual.canAskAgain ? await ImagePicker.requestMediaLibraryPermissionsAsync() : atual;
  if (pedido.granted) return true;

  // Bloqueado antes: o sistema não mostra o pedido de novo, só os Ajustes resolvem.
  if (!pedido.canAskAgain) {
    const abrir = await perguntar(
      'Acesso às fotos bloqueado',
      'Para escolher uma imagem, permita o acesso às fotos do KingCoin nos ajustes do aparelho.',
      'Abrir ajustes',
    );
    if (abrir) await Linking.openSettings().catch(() => undefined);
  }
  return false;
}

/** Esquece os consentimentos (ao sair da conta, o próximo usuário do aparelho é perguntado de novo). */
export async function esquecerConsentimentos(): Promise<void> {
  await AsyncStorage.multiRemove([CHAVE + 'perfil', CHAVE + 'comprovante']).catch(() => undefined);
}
