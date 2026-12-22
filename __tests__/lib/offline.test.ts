import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';

import {
  adicionarPendencia,
  assinarAtualizacoes,
  cacheMudou,
  comCache,
  comCacheRapido,
  comValidade,
  invalidarCache,
  semCopias,
  TEMPO_FRESCO_MS,
  definirOffline,
  lerPendencias,
  lerSessaoSalva,
  apagarSessaoSalva,
  limparCache,
  limparCopias,
  sincronizarPendencias,
  useOffline,
} from '@/lib/offline';
import type { NovaMovimentacao } from '@/types';

const esperar = () => new Promise((resolver) => setTimeout(resolver, 0));
const erroDeRede = () => Object.assign(new Error('Sem conexão'), { rede: true });

function nova(valor: number): NovaMovimentacao {
  return { categoria_id: 1, data: '2026-11-03', valor, descricao: `v${valor}`, comprovante_path: null };
}

beforeEach(async () => {
  await limparCache();
  await AsyncStorage.clear();
  definirOffline(false);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('comCache', () => {
  it('devolve os dados do servidor e guarda uma cópia', async () => {
    const dados = await comCache('lista', async () => [1, 2, 3]);
    await esperar();
    expect(dados).toEqual([1, 2, 3]);
    expect(JSON.parse((await AsyncStorage.getItem('kingcoin:cache:lista')) ?? 'null')).toEqual([1, 2, 3]);
  });

  it('sem internet devolve a última cópia e liga o modo offline', async () => {
    const { result } = await renderHook(() => useOffline());
    await comCache('lista', async () => ['salvo']);
    await esperar();

    let dados: string[] = [];
    await act(async () => {
      dados = await comCache<string[]>('lista', async () => {
        throw erroDeRede();
      });
    });

    expect(dados).toEqual(['salvo']);
    expect(result.current).toBe(true);

    await act(async () => {
      await comCache('lista', async () => ['novo']);
    });
    expect(result.current).toBe(false);
  });

  it('sem internet e sem cópia repassa o erro', async () => {
    await expect(
      comCache('nunca-salvo', async () => {
        throw erroDeRede();
      }),
    ).rejects.toThrow('Sem conexão');
  });

  it('erro que não é de rede nunca usa o cache', async () => {
    await comCache('lista', async () => ['salvo']);
    await esperar();
    await expect(
      comCache('lista', async () => {
        throw new Error('permission denied');
      }),
    ).rejects.toThrow('permission denied');
  });

  it('chaves diferentes não se misturam', async () => {
    await comCache('usuarioA:movs', async () => ['A']);
    await esperar();
    await expect(
      comCache('usuarioB:movs', async () => {
        throw erroDeRede();
      }),
    ).rejects.toThrow();
  });
});

describe('comCacheRapido (mostra o salvo e atualiza por trás)', () => {
  it('sem cópia espera o servidor; logo depois usa a memória sem perguntar de novo', async () => {
    const buscar = jest.fn(async () => ['servidor']);
    expect(await comCacheRapido('rapido', buscar)).toEqual(['servidor']);
    expect(await comCacheRapido('rapido', buscar)).toEqual(['servidor']);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('pedidos ao mesmo tempo sem cópia vão ao servidor uma vez só', async () => {
    const buscar = jest.fn(async () => 1);
    const [a, b] = await Promise.all([comCacheRapido('junto', buscar), comCacheRapido('junto', buscar)]);
    expect([a, b]).toEqual([1, 1]);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('cópia do aparelho aparece na hora e a versão nova chega por trás com aviso', async () => {
    await AsyncStorage.setItem('kingcoin:cache:aparelho', JSON.stringify(['antigo']));
    const aviso = jest.fn();
    const sair = assinarAtualizacoes(aviso);

    const buscar = jest.fn(async () => ['novo']);
    expect(await comCacheRapido('aparelho', buscar)).toEqual(['antigo']);
    await esperar();
    await esperar();

    expect(buscar).toHaveBeenCalledTimes(1);
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(await comCacheRapido('aparelho', buscar)).toEqual(['novo']);
    sair();
  });

  it('não avisa quando o servidor devolve o mesmo que a cópia', async () => {
    await AsyncStorage.setItem('kingcoin:cache:igual', JSON.stringify({ a: 1 }));
    const aviso = jest.fn();
    const sair = assinarAtualizacoes(aviso);
    await comCacheRapido('igual', async () => ({ a: 1 }));
    await esperar();
    await esperar();
    expect(aviso).not.toHaveBeenCalled();
    sair();
  });

  it('depois do tempo de validade, mostra a cópia e atualiza por trás', async () => {
    const agora = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await comCacheRapido('validade', async () => 'v1');
    agora.mockReturnValue(1_000_000 + TEMPO_FRESCO_MS + 1);

    const buscar = jest.fn(async () => 'v2');
    expect(await comCacheRapido('validade', buscar)).toBe('v1');
    await esperar();
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('invalidarCache faz a próxima leitura buscar de novo (mostrando a cópia enquanto isso)', async () => {
    await comCacheRapido('mudou', async () => 'antes');
    invalidarCache();
    const buscar = jest.fn(async () => 'depois');
    expect(await comCacheRapido('mudou', buscar)).toBe('antes');
    await esperar();
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(await comCacheRapido('mudou', buscar)).toBe('depois');
  });

  it('falha por trás mantém a cópia sem quebrar', async () => {
    await AsyncStorage.setItem('kingcoin:cache:falha', JSON.stringify('guardado'));
    const buscar = jest.fn(async () => {
      throw new Error('permission denied');
    });
    expect(await comCacheRapido('falha', buscar)).toBe('guardado');
    await esperar();
    await esperar();
    expect(await comCacheRapido('falha', buscar)).toBe('guardado');
  });

  it('semCopias sempre vai ao servidor', async () => {
    await comCacheRapido('forcar', async () => 'cache');
    const buscar = jest.fn(async () => 'servidor');
    expect(await semCopias(() => comCacheRapido('forcar', buscar))).toBe('servidor');
    expect(buscar).toHaveBeenCalledTimes(1);
    // depois volta a usar a memória
    expect(await comCacheRapido('forcar', buscar)).toBe('servidor');
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('cacheMudou avisa quem assina e para de avisar quem saiu', () => {
    const aviso = jest.fn();
    const sair = assinarAtualizacoes(aviso);
    cacheMudou();
    sair();
    cacheMudou();
    expect(aviso).toHaveBeenCalledTimes(1);
  });

  it('limparCache esquece a memória (outra conta não vê os dados)', async () => {
    await comCacheRapido('conta', async () => 'da conta A');
    await limparCache();
    expect(await comCacheRapido('conta', async () => 'da conta B')).toBe('da conta B');
  });
});

describe('comValidade (link da foto)', () => {
  it('reutiliza até vencer e depois busca de novo', async () => {
    const buscar = jest.fn().mockResolvedValueOnce('link1').mockResolvedValueOnce('link2');
    expect(await comValidade('foto:a', 1000, buscar)).toBe('link1');
    expect(await comValidade('foto:a', 1000, buscar)).toBe('link1');
    expect(buscar).toHaveBeenCalledTimes(1);

    const agora = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 2000);
    expect(await comValidade('foto:a', 1000, buscar)).toBe('link2');
    agora.mockRestore();
  });

  it('não guarda falha e não grava depois de sair da conta', async () => {
    expect(await comValidade('foto:b', 1000, async () => null)).toBeNull();
    expect(await comValidade('foto:b', 1000, async () => 'ok')).toBe('ok');

    let responder: (v: string) => void = () => undefined;
    const pedido = comValidade('foto:c', 1000, () => new Promise<string>((r) => (responder = r)));
    await esperar();
    await limparCopias();
    responder('link antigo');
    await pedido;
    await esperar();
    expect((await AsyncStorage.getAllKeys()).filter((c) => c.includes('foto:'))).toEqual([]);
  });
});

describe('fila de pendências', () => {
  it('guarda na ordem com ids negativos e únicos, mesmo no mesmo milissegundo', async () => {
    const agora = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    await adicionarPendencia(nova(1), 'u1');
    await adicionarPendencia(nova(2), 'u1');
    await adicionarPendencia(nova(3), 'u1');
    agora.mockRestore();

    const lista = await lerPendencias('u1');
    expect(lista.map((p) => p.dados.valor)).toEqual([1, 2, 3]);
    expect(lista.every((p) => p.localId < 0)).toBe(true);
    expect(new Set(lista.map((p) => p.localId)).size).toBe(3);
  });

  it('sincroniza tudo e esvazia a fila', async () => {
    await adicionarPendencia(nova(1), 'u1');
    await adicionarPendencia(nova(2), 'u1');
    const enviar = jest.fn(async (_dados: NovaMovimentacao) => undefined);

    expect(await sincronizarPendencias('u1', enviar)).toBe(2);
    expect(enviar.mock.calls.map(([d]) => d.valor)).toEqual([1, 2]);
    expect(await lerPendencias('u1')).toEqual([]);
  });

  it('para na primeira falha de rede e mantém o restante na ordem', async () => {
    for (const v of [1, 2, 3]) await adicionarPendencia(nova(v), 'u1');
    const enviar = jest
      .fn(async (_dados: NovaMovimentacao) => undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(erroDeRede());

    expect(await sincronizarPendencias('u1', enviar)).toBe(1);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect((await lerPendencias('u1')).map((p) => p.dados.valor)).toEqual([2, 3]);
  });

  it('descarta item inválido sem travar os próximos', async () => {
    for (const v of [1, 2, 3]) await adicionarPendencia(nova(v), 'u1');
    const enviar = jest
      .fn(async (_dados: NovaMovimentacao) => undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('violates foreign key constraint'))
      .mockResolvedValueOnce(undefined);

    expect(await sincronizarPendencias('u1', enviar)).toBe(2);
    expect(await lerPendencias('u1')).toEqual([]);
  });

  it('fila vazia não chama o envio', async () => {
    const enviar = jest.fn(async (_dados: NovaMovimentacao) => undefined);
    expect(await sincronizarPendencias('u1', enviar)).toBe(0);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('fila corrompida é tratada como vazia', async () => {
    await AsyncStorage.setItem('kingcoin:pendencias', '{não é json');
    expect(await lerPendencias('u1')).toEqual([]);
  });
});

describe('fila com dono', () => {
  it('não mostra nem envia os itens de outra pessoa, e os mantém guardados', async () => {
    await adicionarPendencia(nova(1), 'u1');
    await adicionarPendencia(nova(2), 'u2');
    const enviar = jest.fn(async (_dados: NovaMovimentacao) => undefined);

    expect(await sincronizarPendencias('u2', enviar)).toBe(1);
    expect(enviar.mock.calls.map(([d]) => d.valor)).toEqual([2]);
    expect(await lerPendencias('u2')).toEqual([]);
    expect((await lerPendencias('u1')).map((p) => p.dados.valor)).toEqual([1]);
  });

  it('não perde o que foi criado durante o envio', async () => {
    await adicionarPendencia(nova(1), 'u1');
    await sincronizarPendencias('u1', async () => adicionarPendencia(nova(2), 'u1'));
    expect((await lerPendencias('u1')).map((p) => p.dados.valor)).toEqual([2]);
  });
});

describe('fim da sessão', () => {
  it('limparCopias apaga as leituras e mantém a fila do dono', async () => {
    await comCache('u1:lista', async () => [1]);
    await adicionarPendencia(nova(1), 'u1');
    await esperar();
    await limparCopias();
    expect(await AsyncStorage.getAllKeys()).toEqual(['kingcoin:pendencias']);
  });

  it('resposta que chega depois da limpeza não é gravada', async () => {
    let responder: (v: number[]) => void = () => undefined;
    const pedido = comCacheRapido('u1:lista', () => new Promise<number[]>((r) => (responder = r)));
    await esperar();
    await limparCopias();
    responder([1]);
    await pedido;
    await esperar();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('apagarSessaoSalva remove só a sessão', async () => {
    await AsyncStorage.multiSet([['sb-x-auth-token', '{}'], ['sb-x-auth-token-code-verifier', 'v'], ['kingcoin:tema', 'claro']]);
    await apagarSessaoSalva();
    expect(await AsyncStorage.getAllKeys()).toEqual(['kingcoin:tema']);
  });
});

describe('limparCache', () => {
  it('apaga só o cache e as pendências do KingCoin', async () => {
    await AsyncStorage.multiSet([
      ['kingcoin:cache:a', '1'],
      ['kingcoin:cache:b', '2'],
      ['kingcoin:pendencias', '[]'],
      ['kingcoin:tema', 'claro'],
      ['outro-app', 'x'],
    ]);
    await limparCache();
    const chaves = [...(await AsyncStorage.getAllKeys())].sort();
    expect(chaves).toEqual(['kingcoin:tema', 'outro-app']);
  });
});

describe('lerSessaoSalva', () => {
  it('lê a sessão gravada pelo Supabase', async () => {
    await AsyncStorage.setItem(
      'sb-abcdef-auth-token',
      JSON.stringify({ access_token: 't', refresh_token: 'r', user: { id: 'u1' } }),
    );
    expect((await lerSessaoSalva())?.user.id).toBe('u1');
  });

  it('sem sessão, sessão sem usuário ou JSON inválido dá null', async () => {
    expect(await lerSessaoSalva()).toBeNull();
    await AsyncStorage.setItem('sb-x-auth-token', JSON.stringify({ access_token: 't' }));
    expect(await lerSessaoSalva()).toBeNull();
    await AsyncStorage.setItem('sb-x-auth-token', 'quebrado{');
    expect(await lerSessaoSalva()).toBeNull();
  });
});
