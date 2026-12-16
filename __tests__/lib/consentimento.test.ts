import * as ImagePicker from 'expo-image-picker';
import { Linking, Platform } from 'react-native';

import { Alert } from '@/lib/alerta';
import { pedirAcessoGaleria } from '@/lib/consentimento';

jest.mock('expo-image-picker', () => ({
  getMediaLibraryPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
type Permissao = Awaited<ReturnType<typeof ImagePicker.getMediaLibraryPermissionsAsync>>;
const permissao = (granted: boolean, canAskAgain = true) => ({ granted, canAskAgain }) as Permissao;

/** Responde o diálogo de ajustes: true = "Abrir ajustes", false = "Agora não". */
function responder(abrir: boolean) {
  return jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, botoes) => {
    botoes?.find((b) => (abrir ? b.style !== 'cancel' : b.style === 'cancel'))?.onPress?.();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
  Platform.OS = 'ios';
});

describe('pedirAcessoGaleria (permissão padrão do sistema)', () => {
  it('pede a permissão do sistema na primeira vez', async () => {
    const alerta = responder(true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false));
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue(permissao(true));

    expect(await pedirAcessoGaleria()).toBe(true);
    expect(picker.requestMediaLibraryPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(alerta).not.toHaveBeenCalled(); // nenhum diálogo próprio do app
  });

  it('permissão já dada não é pedida de novo', async () => {
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(true));
    expect(await pedirAcessoGaleria()).toBe(true);
    expect(picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  });

  it('negado agora (o sistema ainda pode perguntar depois): só desiste', async () => {
    const alerta = responder(true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false));
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false, true));
    expect(await pedirAcessoGaleria()).toBe(false);
    expect(alerta).not.toHaveBeenCalled();
  });

  it('bloqueado antes: oferece abrir os ajustes', async () => {
    const ajustes = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const alerta = responder(true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false, false));

    expect(await pedirAcessoGaleria()).toBe(false);
    expect(picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
    expect(alerta).toHaveBeenCalledWith('Acesso às fotos bloqueado', expect.any(String), expect.any(Array));
    expect(ajustes).toHaveBeenCalledTimes(1);
  });

  it('bloqueado e a pessoa não quer abrir os ajustes', async () => {
    const ajustes = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    responder(false);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false, false));
    expect(await pedirAcessoGaleria()).toBe(false);
    expect(ajustes).not.toHaveBeenCalled();
  });

  it('falha ao abrir os ajustes não quebra', async () => {
    jest.spyOn(Linking, 'openSettings').mockRejectedValue(new Error('sem ajustes'));
    responder(true);
    picker.getMediaLibraryPermissionsAsync.mockResolvedValue(permissao(false, false));
    expect(await pedirAcessoGaleria()).toBe(false);
  });

  it('na web não há permissão: abre direto o seletor de arquivos', async () => {
    Platform.OS = 'web';
    expect(await pedirAcessoGaleria()).toBe(true);
    expect(picker.getMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  });
});
