import * as ImagePicker from 'expo-image-picker';
import { Linking, Platform } from 'react-native';

import { Alert } from './alerta';

/**
 * Pede a permissão padrão do sistema (iPhone/Android) para acessar as fotos antes de
 * abrir a galeria. Se o acesso foi bloqueado antes, o sistema não pergunta de novo:
 * oferecemos abrir os Ajustes. Devolve `false` se não houver permissão (quem chamou só
 * desiste, sem mostrar erro).
 */
export async function pedirAcessoGaleria(): Promise<boolean> {
  // No navegador quem escolhe o arquivo é o seletor do próprio sistema: não há permissão.
  if (Platform.OS === 'web') return true;

  const atual = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (atual.granted) return true;

  const pedido = atual.canAskAgain ? await ImagePicker.requestMediaLibraryPermissionsAsync() : atual;
  if (pedido.granted) return true;

  if (!pedido.canAskAgain) {
    const abrir = await new Promise<boolean>((resolver) => {
      Alert.alert(
        'Acesso às fotos bloqueado',
        'Para escolher uma imagem, permita o acesso às fotos do KingCoin nos ajustes do aparelho.',
        [
          { text: 'Agora não', style: 'cancel', onPress: () => resolver(false) },
          { text: 'Abrir ajustes', onPress: () => resolver(true) },
        ],
      );
    });
    if (abrir) await Linking.openSettings().catch(() => undefined);
  }
  return false;
}
