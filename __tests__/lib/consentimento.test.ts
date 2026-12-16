import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Linking, Platform } from 'react-native';

import { Alert } from '@/lib/alerta';
import { esquecerConsentimentos, pedirAcessoGaleria } from '@/lib/consentimento';

jest.mock('expo-image-picker', () => ({
  getMediaLibraryPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
type Permissao = Awaited<ReturnType<typeof ImagePicker.getMediaLibraryPermissionsAsync>>;
const permissao = (granted: boolean, canAskAgain = true) => ({ granted, canAskAgain }) as Permissao;

/** Responde os diálogos na ordem: true = botão de confirmar, false = "Agora não". */
function responder(...respostas: boolean[]) {
  return jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, botoes) => {
    const sim = respostas.shift();
    const botao = botoes?.find((b) => (sim ? b.style !== 'cancel' : b.style === 'cancel'));
    botao?.onPress?.();
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.restoreAllMocks();
  Platform.OS = 'ios';
});

describe('pedirAcessoGaleria', () => {
  it('explica o uso, guarda o consentimento e pede a permissão do sistema', async () => {
    const alerta = responder(true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false));
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue(permissao(true));

    expect(await pedirAcessoGaleria('comprovante')).toBe(true);
    expect(alerta).toHaveBeenCalledWith('Acessar suas fotos', expect.stringContaining('comprovante'), expect.any(Array));
    expect(picker.requestMediaLibraryPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem('kingcoin:consentimento:galeria:comprovante')).toBe('sim');
  });

  it('não pergunta de novo depois de consentir, e cada finalidade é separada', async () => {
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(true));
    const alerta = responder(true, true);

    await pedirAcessoGaleria('perfil');
    await pedirAcessoGaleria('perfil');
    expect(alerta).toHaveBeenCalledTimes(1);

    await pedirAcessoGaleria('comprovante');
    expect(alerta).toHaveBeenCalledTimes(2);
  });

  it('"Agora não" desiste sem abrir o pedido do sistema nem guardar nada', async () => {
    responder(false);
    expect(await pedirAcessoGaleria('perfil')).toBe(false);
    expect(picker.getMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem('kingcoin:consentimento:galeria:perfil')).toBeNull();
  });

  it('permissão já dada pelo sistema não é pedida de novo', async () => {
    responder(true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(true));
    expect(await pedirAcessoGaleria('perfil')).toBe(true);
    expect(picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  });

  it('negado agora (dá para pedir de novo depois): só desiste', async () => {
    const alerta = responder(true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false));
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false, true));
    expect(await pedirAcessoGaleria('perfil')).toBe(false);
    expect(alerta).toHaveBeenCalledTimes(1);
  });

  it('bloqueado antes: oferece abrir os ajustes', async () => {
    const ajustes = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const alerta = responder(true, true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false, false));

    expect(await pedirAcessoGaleria('perfil')).toBe(false);
    expect(picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
    expect(alerta).toHaveBeenLastCalledWith('Acesso às fotos bloqueado', expect.any(String), expect.any(Array));
    expect(ajustes).toHaveBeenCalledTimes(1);
  });

  it('bloqueado e a pessoa não quer abrir os ajustes', async () => {
    const ajustes = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    responder(true, false);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false, false));
    expect(await pedirAcessoGaleria('perfil')).toBe(false);
    expect(ajustes).not.toHaveBeenCalled();
  });

  it('na web só pede o consentimento (o seletor de arquivos não tem permissão)', async () => {
    Platform.OS = 'web';
    responder(true);
    expect(await pedirAcessoGaleria('perfil')).toBe(true);
    expect(picker.getMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  });

  it('esquecerConsentimentos faz perguntar de novo (outro usuário no aparelho)', async () => {
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(true));
    const alerta = responder(true, true);
    await pedirAcessoGaleria('perfil');
    await esquecerConsentimentos();
    await pedirAcessoGaleria('perfil');
    expect(alerta).toHaveBeenCalledTimes(2);
  });

  it('falhas do armazenamento ou dos ajustes não quebram o fluxo', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValue(new Error('disco'));
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('disco'));
    jest.spyOn(AsyncStorage, 'multiRemove').mockRejectedValue(new Error('disco'));
    jest.spyOn(Linking, 'openSettings').mockRejectedValue(new Error('sem ajustes'));
    responder(true, true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false, false));

    expect(await pedirAcessoGaleria('perfil')).toBe(false);
    await expect(esquecerConsentimentos()).resolves.toBeUndefined();
  });
});
