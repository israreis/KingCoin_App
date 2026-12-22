import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';

import type { NovaMovimentacao } from '@/types';

import { ehErroDeRede } from './erros';

// --- Estado "sem conexão" ----------------------------------------------------

let offline = false;
const ouvintes = new Set<() => void>();

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

export function definirOffline(valor: boolean) {
  if (offline === valor) return;
  offline = valor;
  ouvintes.forEach((ouvinte) => ouvinte());
}

export function useOffline(): boolean {
  return useSyncExternalStore(assinar, () => offline, () => false);
}

// --- Cache de leitura --------------------------------------------------------

const PREFIXO = 'kingcoin:cache:';
const CHAVE_PENDENCIAS = 'kingcoin:pendencias';
/** Muda quando as cópias são apagadas: respostas pedidas antes disso não são mais gravadas. */
let geracao = 0;

async function lerJson<T>(chave: string): Promise<T | null> {
  try {
    const bruto = await AsyncStorage.getItem(chave);
    return bruto ? (JSON.parse(bruto) as T) : null;
  } catch {
    return null;
  }
}

/**
 * Busca no servidor e guarda uma cópia. Sem internet, devolve a última cópia salva.
 */
export async function comCache<T>(chave: string, buscar: () => Promise<T>): Promise<T> {
  const inicio = geracao;
  try {
    const dados = await buscar();
    definirOffline(false);
    if (inicio === geracao) AsyncStorage.setItem(PREFIXO + chave, JSON.stringify(dados)).catch(() => undefined);
    return dados;
  } catch (e) {
    if (!ehErroDeRede(e)) throw e;
    definirOffline(true);
    const salvo = await lerJson<T>(PREFIXO + chave);
    if (salvo !== null) return salvo;
    throw e;
  }
}

// --- Cache rápido: mostra o salvo na hora e atualiza por trás ------------------
//
// "stale-while-revalidate": a tela abre com a última cópia (da memória ou do aparelho)
// e a versão nova é buscada em segundo plano. Quando ela chega e é diferente, quem
// estiver assinando (useDados) busca de novo e recebe os dados novos, sem piscar.

/** Por quanto tempo uma cópia recém-buscada é usada sem perguntar ao servidor. */
export const TEMPO_FRESCO_MS = 30_000;

type Entrada = { dados: unknown; quando: number };
const memoria = new Map<string, Entrada>();
const emAndamento = new Map<string, Promise<unknown>>();
const ouvintesDados = new Set<() => void>();
let ignorarCopias = false;

/** Avisa quando dados mostrados da cópia foram atualizados pelo servidor. */
export function assinarAtualizacoes(ouvinte: () => void): () => void {
  ouvintesDados.add(ouvinte);
  return () => {
    ouvintesDados.delete(ouvinte);
  };
}

function avisarAtualizacao() {
  ouvintesDados.forEach((ouvinte) => ouvinte());
}

/** Marca todas as cópias como antigas (depois de criar, editar ou excluir algo). */
export function invalidarCache(): void {
  memoria.forEach((entrada) => {
    entrada.quando = 0;
  });
}

/** Algo mudou no servidor por fora da tela (ex.: recorrências lançadas): atualiza quem está aberto. */
export function cacheMudou(): void {
  invalidarCache();
  avisarAtualizacao();
}

/** Executa `buscar` indo sempre ao servidor (ex.: puxar para atualizar). */
export async function semCopias<T>(buscar: () => Promise<T>): Promise<T> {
  ignorarCopias = true;
  try {
    return await buscar();
  } finally {
    ignorarCopias = false;
  }
}

/** Busca no servidor (uma vez por chave, mesmo com várias telas pedindo) e guarda na memória. */
function revalidar<T>(chave: string, buscar: () => Promise<T>): Promise<T> {
  const atual = emAndamento.get(chave);
  if (atual) return atual as Promise<T>;
  const inicio = geracao;
  const pedido = comCache(chave, buscar)
    .then((dados) => {
      if (inicio === geracao) memoria.set(chave, { dados, quando: Date.now() });
      return dados;
    })
    .finally(() => {
      if (emAndamento.get(chave) === pedido) emAndamento.delete(chave);
    });
  emAndamento.set(chave, pedido);
  return pedido;
}

/**
 * Leitura rápida: devolve na hora a última cópia (memória ou aparelho) e, se ela tiver
 * mais de TEMPO_FRESCO_MS, atualiza em segundo plano. Sem cópia, espera o servidor
 * (com o mesmo comportamento offline de `comCache`).
 */
export async function comCacheRapido<T>(chave: string, buscar: () => Promise<T>): Promise<T> {
  if (!ignorarCopias) {
    let salvo = memoria.get(chave);
    if (!salvo) {
      const doAparelho = await lerJson<T>(PREFIXO + chave);
      if (doAparelho !== null) {
        salvo = { dados: doAparelho, quando: 0 };
        memoria.set(chave, salvo);
      }
    }
    if (salvo) {
      if (Date.now() - salvo.quando > TEMPO_FRESCO_MS) {
        const antes = JSON.stringify(salvo.dados);
        revalidar(chave, buscar).then(
          (novos) => {
            if (JSON.stringify(novos) !== antes) avisarAtualizacao();
          },
          () => undefined, // falhou por trás: continua mostrando a cópia
        );
      }
      return salvo.dados as T;
    }
  }
  return revalidar(chave, buscar);
}

/**
 * Guarda no aparelho algo que vale por um tempo certo (ex.: link assinado) e o reutiliza até vencer.
 * Some junto com as outras cópias ao sair da conta. `null` não é guardado.
 */
export async function comValidade<T>(
  chave: string,
  validadeMs: number,
  buscar: () => Promise<T | null>,
): Promise<T | null> {
  const salvo = await lerJson<{ dados: T; ate: number }>(PREFIXO + chave);
  if (salvo && salvo.ate > Date.now()) return salvo.dados;
  const inicio = geracao;
  const ate = Date.now() + validadeMs;
  const dados = await buscar();
  if (dados !== null && inicio === geracao) {
    AsyncStorage.setItem(PREFIXO + chave, JSON.stringify({ dados, ate })).catch(() => undefined);
  }
  return dados;
}

async function apagarChaves(filtro: (chave: string) => boolean): Promise<void> {
  try {
    const chaves = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(chaves.filter(filtro));
  } catch {
    // sem problemas: o cache é só uma conveniência
  }
}

/**
 * Apaga as cópias de leitura quando a sessão termina por qualquer motivo. A fila de envio fica:
 * ela tem dono e só volta a ser usada quando a mesma pessoa entrar.
 */
export async function limparCopias(): Promise<void> {
  geracao++;
  memoria.clear();
  emAndamento.clear();
  await apagarChaves((c) => c.startsWith(PREFIXO));
}

/** Apaga cache e pendências (ao sair da conta). */
export async function limparCache(): Promise<void> {
  await limparCopias();
  await apagarChaves((c) => c === CHAVE_PENDENCIAS);
}

/** Remove a sessão do aparelho quando o Supabase não conseguiu (sem internet e token vencido). */
export async function apagarSessaoSalva(): Promise<void> {
  const chaves = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(chaves.filter((c) => c.startsWith('sb-') && c.includes('-auth-token')));
}

/** Sessão gravada pelo Supabase no aparelho (usada quando não dá para renová-la offline). */
export async function lerSessaoSalva(): Promise<Session | null> {
  try {
    const chaves = await AsyncStorage.getAllKeys();
    const chave = chaves.find((c) => c.startsWith('sb-') && c.endsWith('-auth-token'));
    if (!chave) return null;
    const sessao = await lerJson<Session>(chave);
    return sessao?.user ? sessao : null;
  } catch {
    return null;
  }
}

// --- Fila de movimentações criadas sem internet ---------------------------------

/** `dono`: id do usuário que criou. Itens de versões antigas do app não têm esse campo. */
export type Pendencia = { localId: number; dados: NovaMovimentacao; dono?: string };

async function lerFila(): Promise<Pendencia[]> {
  return (await lerJson<Pendencia[]>(CHAVE_PENDENCIAS)) ?? [];
}

/** Só as pendências deste usuário (e as antigas, sem dono, para não perder lançamentos). */
export async function lerPendencias(dono: string): Promise<Pendencia[]> {
  return (await lerFila()).filter((p) => !p.dono || p.dono === dono);
}

export async function adicionarPendencia(dados: NovaMovimentacao, dono: string): Promise<void> {
  const lista = await lerFila();
  // Ids locais negativos e únicos, mesmo se duas forem criadas no mesmo milissegundo.
  const menor = lista.reduce((m, p) => Math.min(m, p.localId), 0);
  lista.push({ localId: Math.min(-Date.now(), menor - 1), dados, dono });
  await AsyncStorage.setItem(CHAVE_PENDENCIAS, JSON.stringify(lista));
}

/** Envia as pendências do usuário; para na primeira falha de conexão. Devolve quantas foram enviadas. */
export async function sincronizarPendencias(
  dono: string,
  enviar: (dados: NovaMovimentacao) => Promise<void>,
): Promise<number> {
  const lista = await lerPendencias(dono);
  if (lista.length === 0) return 0;

  const resolvidas = new Set<number>();
  let enviadas = 0;

  for (const { localId, dados } of lista) {
    try {
      await enviar(dados);
      enviadas++;
    } catch (e) {
      if (ehErroDeRede(e)) break;
      // Erro de validação (ex.: categoria apagada): descarta para não travar a fila.
    }
    resolvidas.add(localId);
  }

  // Lê de novo: a fila pode ter itens de outra pessoa ou criados durante o envio.
  const restantes = (await lerFila()).filter((p) => !resolvidas.has(p.localId));
  await AsyncStorage.setItem(CHAVE_PENDENCIAS, JSON.stringify(restantes));
  if (enviadas > 0) invalidarCache();
  return enviadas;
}
