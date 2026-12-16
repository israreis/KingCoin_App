import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { assinarAtualizacoes, semCopias } from './offline';

/**
 * Carrega dados sempre que a tela ganha foco e permite recarregar manualmente
 * (pull-to-refresh). `deps` deve listar tudo o que `carregar` usa.
 *
 * As leituras da API usam cópias em cache: a tela abre na hora com os últimos dados e,
 * se o servidor trouxer algo diferente, busca de novo sozinha (sem mostrar carregando).
 * Puxar para atualizar sempre vai ao servidor.
 */
export function useDados<T>(carregar: () => Promise<T>, deps: readonly unknown[]) {
  const [dados, setDados] = useState<T | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const executar = useCallback(carregar, deps);

  const buscar = useCallback(
    async (forcar = false) => {
      try {
        setErro(null);
        setDados(await (forcar ? semCopias(executar) : executar()));
      } catch (e) {
        setErro(e instanceof Error ? e.message : 'Não foi possível carregar os dados.');
      } finally {
        setCarregando(false);
        setAtualizando(false);
      }
    },
    [executar],
  );

  useFocusEffect(
    useCallback(() => {
      buscar();
      // Enquanto a tela está aberta, recebe os dados novos que chegarem por trás.
      return assinarAtualizacoes(() => {
        buscar();
      });
    }, [buscar]),
  );

  const atualizar = useCallback(() => {
    setAtualizando(true);
    buscar(true);
  }, [buscar]);

  return { dados, carregando, atualizando, erro, atualizar };
}
