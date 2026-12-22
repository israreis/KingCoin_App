import * as ImagePicker from 'expo-image-picker';
import { Image } from 'react-native';

import type {
  Categoria,
  Meta,
  Movimentacao,
  NovaMeta,
  NovaMovimentacao,
  NovaRecorrencia,
  Orcamento,
  Perfil,
  Recorrencia,
  Tipo,
} from '@/types';

import { pedirAcessoGaleria } from './consentimento';
import { caminhoDaFoto } from './fotos';
import { ehErroDeRede, falhar } from './erros';
import { hojeISO, moeda } from './format';
import {
  adicionarPendencia,
  cacheMudou,
  comCacheRapido,
  comValidade,
  invalidarCache,
  lerPendencias,
  lerSessaoSalva,
  sincronizarPendencias,
} from './offline';
import { calcularPeriodo, intervaloMes, mesAtual } from './periodos';
import { recorrenciasPrevistas } from './saldos';
import { supabase } from './supabase';

/**
 * Depois de qualquer escrita (dando certo ou não), as cópias em cache ficam antigas:
 * a próxima leitura mostra o que tem e já busca a versão nova.
 */
function comInvalidacao<A extends unknown[], R>(escrever: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    invalidarCache();
    try {
      return await escrever(...args);
    } finally {
      invalidarCache();
    }
  };
}

const CAMPOS_CATEGORIA = 'id, nome, tipo, user_id';
const CAMPOS_MOVIMENTACAO = `id, data, valor, descricao, categoria_id, comprovante_path, categorias(${CAMPOS_CATEGORIA})`;

async function usuarioAtual(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('Sessão expirada. Entre novamente.');
  return id;
}

/** Id do usuário logado (funciona sem internet). */
async function idUsuario(): Promise<string | undefined> {
  let id: string | undefined;
  try {
    const { data } = await supabase.auth.getSession();
    id = data.session?.user.id;
  } catch {
    id = undefined;
  }
  return id ?? (await lerSessaoSalva())?.user.id;
}

/** Prefixo de cache por usuário. */
async function chaveCache(nome: string): Promise<string> {
  return `${(await idUsuario()) ?? 'anonimo'}:${nome}`;
}

// --- Categorias ------------------------------------------------------------

async function buscarCategoriasServidor(): Promise<Categoria[]> {
  const { data, error } = await supabase
    .from('categorias')
    .select(CAMPOS_CATEGORIA)
    .order('nome');
  falhar(error);
  return (data ?? []) as Categoria[];
}

export async function listarCategorias(): Promise<Categoria[]> {
  return comCacheRapido(await chaveCache('categorias'), buscarCategoriasServidor);
}

async function criarCategoriaServidor(nome: string, tipo: Tipo): Promise<void> {
  const userId = await usuarioAtual();
  const { error } = await supabase.from('categorias').insert({ nome, tipo, user_id: userId });
  falhar(error);
}

async function renomearCategoriaServidor(id: number, nome: string): Promise<void> {
  const { error } = await supabase.from('categorias').update({ nome }).eq('id', id);
  falhar(error);
}

async function excluirCategoriaServidor(id: number): Promise<void> {
  const { error } = await supabase.from('categorias').delete().eq('id', id);
  falhar(error);
}

// --- Movimentações ---------------------------------------------------------

type FiltroMovimentacoes = {
  inicio?: string;
  fim?: string;
  limite?: number;
};

async function buscarMovimentacoesServidor(filtro: FiltroMovimentacoes): Promise<Movimentacao[]> {
  let consulta = supabase
    .from('movimentacoes')
    .select(CAMPOS_MOVIMENTACAO)
    .order('data', { ascending: false })
    .order('id', { ascending: false });

  if (filtro.inicio) consulta = consulta.gte('data', filtro.inicio);
  if (filtro.fim) consulta = consulta.lte('data', filtro.fim);
  if (filtro.limite) consulta = consulta.limit(filtro.limite);

  const { data, error } = await consulta;
  falhar(error);
  return (data ?? []) as unknown as Movimentacao[];
}

let sincronizacao: Promise<number> | null = null;

async function enviarPendencias(): Promise<number> {
  const dono = await idUsuario();
  if (!dono) return 0;
  return sincronizarPendencias(dono, async (dados) => {
    // A sessão mudou no meio do envio: para e guarda o resto para o dono.
    if ((await idUsuario()) !== dono) throw Object.assign(new Error('Sessão trocada'), { rede: true });
    await inserirMovimentacao(dados);
  });
}

/** Envia as movimentações criadas sem internet (uma sincronização por vez). */
function sincronizar(): Promise<number> {
  if (!sincronizacao) {
    sincronizacao = enviarPendencias()
      .catch(() => 0)
      .finally(() => {
        sincronizacao = null;
      });
  }
  return sincronizacao;
}

/** Junta à lista as movimentações que ainda aguardam envio. */
async function mesclarPendencias(
  lista: Movimentacao[],
  filtro: FiltroMovimentacoes,
): Promise<Movimentacao[]> {
  const dono = await idUsuario();
  const pendencias = dono ? await lerPendencias(dono) : [];
  if (pendencias.length === 0) return lista;

  const categorias = await listarCategorias().catch(() => [] as Categoria[]);
  const locais: Movimentacao[] = [];
  for (const { localId, dados } of pendencias) {
    if (filtro.inicio && dados.data < filtro.inicio) continue;
    if (filtro.fim && dados.data > filtro.fim) continue;
    const categoria = categorias.find((c) => c.id === dados.categoria_id);
    if (!categoria) continue;
    locais.push({ id: localId, ...dados, categorias: categoria, pendente: true });
  }

  const todas = [...locais, ...lista].sort((a, b) => b.data.localeCompare(a.data));
  return filtro.limite ? todas.slice(0, filtro.limite) : todas;
}

export async function listarMovimentacoes(
  filtro: FiltroMovimentacoes = {},
): Promise<Movimentacao[]> {
  await sincronizar();
  const nome = `movs:${filtro.inicio ?? ''}:${filtro.fim ?? ''}:${filtro.limite ?? ''}`;
  const lista = await comCacheRapido(await chaveCache(nome), () => buscarMovimentacoesServidor(filtro));
  return mesclarPendencias(lista, filtro);
}

export async function buscarMovimentacao(id: number): Promise<Movimentacao> {
  const { data, error } = await supabase
    .from('movimentacoes')
    .select(CAMPOS_MOVIMENTACAO)
    .eq('id', id)
    .single();
  falhar(error);
  return data as unknown as Movimentacao;
}

async function inserirMovimentacao(dados: NovaMovimentacao): Promise<void> {
  // Campos explícitos: itens antigos da fila offline podem ter colunas que não existem mais.
  const { categoria_id, data, valor, descricao, comprovante_path } = dados;
  const { error } = await supabase
    .from('movimentacoes')
    .insert({ categoria_id, data, valor, descricao, comprovante_path });
  falhar(error);
}

/** Sem internet, guarda no aparelho e envia depois (`pendente: true`). */
async function criarMovimentacaoServidor(dados: NovaMovimentacao): Promise<{ pendente: boolean }> {
  try {
    await inserirMovimentacao(dados);
    return { pendente: false };
  } catch (e) {
    const dono = await idUsuario();
    if (!ehErroDeRede(e) || !dono) throw e;
    await adicionarPendencia(dados, dono);
    return { pendente: true };
  }
}

async function editarMovimentacaoServidor(id: number, dados: NovaMovimentacao): Promise<void> {
  const { error } = await supabase.from('movimentacoes').update(dados).eq('id', id);
  falhar(error);
}

async function excluirMovimentacaoServidor(id: number): Promise<void> {
  // Apaga também o comprovante anexado, se houver (sem travar a exclusão se falhar).
  const { data } = await supabase
    .from('movimentacoes')
    .select('comprovante_path')
    .eq('id', id)
    .maybeSingle();

  const { error } = await supabase.from('movimentacoes').delete().eq('id', id);
  falhar(error);

  const caminho = (data as { comprovante_path: string | null } | null)?.comprovante_path;
  if (caminho) {
    await supabase.storage.from('comprovantes').remove([caminho]).catch(() => undefined);
  }
}

// --- Metas -----------------------------------------------------------------

async function buscarMetasServidor(): Promise<Meta[]> {
  const { data, error } = await supabase
    .from('metas')
    .select('id, nome, valor_meta, valor_atual, criado_em')
    .order('criado_em', { ascending: false });
  falhar(error);
  return (data ?? []) as Meta[];
}

export async function listarMetas(): Promise<Meta[]> {
  return comCacheRapido(await chaveCache('metas'), buscarMetasServidor);
}

export async function buscarMeta(id: number): Promise<Meta> {
  const { data, error } = await supabase
    .from('metas')
    .select('id, nome, valor_meta, valor_atual, criado_em')
    .eq('id', id)
    .single();
  falhar(error);
  return data as Meta;
}

async function criarMetaServidor(dados: NovaMeta): Promise<void> {
  const { error } = await supabase.from('metas').insert(dados);
  falhar(error);
}

async function editarMetaServidor(id: number, dados: NovaMeta): Promise<void> {
  const { error } = await supabase.from('metas').update(dados).eq('id', id);
  falhar(error);
}

async function excluirMetaServidor(id: number): Promise<void> {
  const { error } = await supabase.from('metas').delete().eq('id', id);
  falhar(error);
}

/** Soma `valor` ao que já foi guardado na meta. */
async function aportarMetaServidor(
  id: number,
  valor: number,
): Promise<{ meta: Meta; antes: number; depois: number }> {
  const meta = await buscarMeta(id);
  const depois = Math.round((meta.valor_atual + valor) * 100) / 100;

  const { error } = await supabase.from('metas').update({ valor_atual: depois }).eq('id', id);
  falhar(error);

  return { meta: { ...meta, valor_atual: depois }, antes: meta.valor_atual, depois };
}

// --- Orçamentos ------------------------------------------------------------

const CAMPOS_ORCAMENTO = `id, categoria_id, valor_limite, categorias(${CAMPOS_CATEGORIA})`;

async function buscarOrcamentosServidor(): Promise<Orcamento[]> {
  const { data, error } = await supabase.from('orcamentos').select(CAMPOS_ORCAMENTO).order('id');
  falhar(error);
  return (data ?? []) as unknown as Orcamento[];
}

export async function listarOrcamentos(): Promise<Orcamento[]> {
  return comCacheRapido(await chaveCache('orcamentos'), buscarOrcamentosServidor);
}

export async function buscarOrcamento(id: number): Promise<Orcamento> {
  const { data, error } = await supabase
    .from('orcamentos')
    .select(CAMPOS_ORCAMENTO)
    .eq('id', id)
    .single();
  falhar(error);
  return data as unknown as Orcamento;
}

async function criarOrcamentoServidor(categoriaId: number, valorLimite: number): Promise<void> {
  const { error } = await supabase
    .from('orcamentos')
    .insert({ categoria_id: categoriaId, valor_limite: valorLimite });
  falhar(error);
}

async function editarOrcamentoServidor(id: number, valorLimite: number): Promise<void> {
  const { error } = await supabase
    .from('orcamentos')
    .update({ valor_limite: valorLimite })
    .eq('id', id);
  falhar(error);
}

async function excluirOrcamentoServidor(id: number): Promise<void> {
  const { error } = await supabase.from('orcamentos').delete().eq('id', id);
  falhar(error);
}

/**
 * Depois de lançar uma despesa, informa se ela fez a categoria atingir 80% ou 100%
 * do orçamento do mês. Devolve o texto do aviso ou null.
 */
export async function avisoDeOrcamento(
  categoriaId: number,
  dataDaDespesa: string,
  valorNovo: number,
): Promise<string | null> {
  const { inicio, fim } = calcularPeriodo('este_mes');
  if (dataDaDespesa < inicio || dataDaDespesa > fim) return null;

  const { data: orcamento } = await supabase
    .from('orcamentos')
    .select('valor_limite, categorias(nome)')
    .eq('categoria_id', categoriaId)
    .maybeSingle();
  if (!orcamento) return null;

  const { data: gastos, error } = await supabase
    .from('movimentacoes')
    .select('valor')
    .eq('categoria_id', categoriaId)
    .gte('data', inicio)
    .lte('data', fim);
  if (error) return null;

  const limite = Number((orcamento as { valor_limite: number }).valor_limite);
  const nome = (orcamento as unknown as { categorias: { nome: string } }).categorias?.nome ?? '';
  const depois = (gastos ?? []).reduce((soma, g) => soma + Number((g as { valor: number }).valor), 0);
  const antes = depois - valorNovo;

  if (antes < limite && depois >= limite) {
    return `Você ultrapassou o orçamento de "${nome}": ${moeda(depois)} de ${moeda(limite)}.`;
  }
  if (antes < limite * 0.8 && depois >= limite * 0.8) {
    return `Atenção: você já usou ${Math.round((depois / limite) * 100)}% do orçamento de "${nome}".`;
  }
  return null;
}

// --- Movimentações recorrentes ------------------------------------------------

const CAMPOS_RECORRENCIA = `id, categoria_id, valor, descricao, dia_do_mes, inicio, ativa, categorias(${CAMPOS_CATEGORIA})`;

async function buscarRecorrenciasServidor(): Promise<Recorrencia[]> {
  const { data, error } = await supabase
    .from('recorrencias')
    .select(CAMPOS_RECORRENCIA)
    .order('dia_do_mes');
  falhar(error);
  return (data ?? []) as unknown as Recorrencia[];
}

export async function listarRecorrencias(): Promise<Recorrencia[]> {
  return comCacheRapido(await chaveCache('recorrencias'), buscarRecorrenciasServidor);
}

export async function buscarRecorrencia(id: number): Promise<Recorrencia> {
  const { data, error } = await supabase
    .from('recorrencias')
    .select(CAMPOS_RECORRENCIA)
    .eq('id', id)
    .single();
  falhar(error);
  return data as unknown as Recorrencia;
}

async function criarRecorrenciaServidor(dados: NovaRecorrencia): Promise<void> {
  const { error } = await supabase.from('recorrencias').insert({ inicio: hojeISO(), ...dados });
  falhar(error);
}

async function editarRecorrenciaServidor(id: number, dados: NovaRecorrencia): Promise<void> {
  const { error } = await supabase.from('recorrencias').update(dados).eq('id', id);
  falhar(error);
}

async function excluirRecorrenciaServidor(id: number): Promise<void> {
  const { error } = await supabase.from('recorrencias').delete().eq('id', id);
  falhar(error);
}

/** Movimentações do mês (AAAA-MM). Em meses futuros, inclui as recorrências previstas. */
export async function listarMovimentacoesDoMes(mes: string): Promise<Movimentacao[]> {
  const movs = await listarMovimentacoes(intervaloMes(mes));
  if (mes <= mesAtual()) return movs;
  const previstas = recorrenciasPrevistas(await listarRecorrencias(), mes);
  return [...movs, ...previstas].sort((a, b) => b.data.localeCompare(a.data));
}

/** Lança as recorrências vencidas. Devolve quantas movimentações foram criadas. */
export async function gerarRecorrencias(): Promise<number> {
  const { data, error } = await supabase.rpc('gerar_recorrencias', { p_hoje: hojeISO() });
  falhar(error);
  return typeof data === 'number' ? data : 0;
}

let ultimaGeracao = 0;

/**
 * Lança as recorrências vencidas em segundo plano (no máximo a cada 5 minutos), sem
 * atrasar a abertura da tela. Se criar movimentações, as telas abertas se atualizam.
 */
export function gerarRecorrenciasPorTras(): void {
  if (Date.now() - ultimaGeracao < 5 * 60_000) return;
  ultimaGeracao = Date.now();
  gerarRecorrencias()
    .then((criadas) => {
      if (criadas > 0) cacheMudou();
    })
    .catch(() => {
      ultimaGeracao = 0; // tenta de novo na próxima abertura
    });
}

// --- Perfil ----------------------------------------------------------------

/** Validade do link assinado da foto de perfil (o bucket é privado). */
const VALIDADE_FOTO_SEGUNDOS = 60 * 60 * 24 * 7;
/** Troca o link um dia antes de vencer. */
const REUSO_FOTO_MS = (VALIDADE_FOTO_SEGUNDOS - 60 * 60 * 24) * 1000;

/**
 * Link temporário para a foto (só o dono consegue: a regra do bucket confere a pasta).
 * O mesmo link é reutilizado: a imagem fica em cache pelo endereço, e um link novo a baixaria de novo.
 */
async function linkDaFoto(valor: string | null): Promise<string | null> {
  const caminho = caminhoDaFoto(valor);
  if (!caminho) return null;
  const link = await comValidade(`foto:${caminho}`, REUSO_FOTO_MS, async () => {
    const { data } = await supabase.storage.from('avatars').createSignedUrl(caminho, VALIDADE_FOTO_SEGUNDOS);
    return data?.signedUrl ?? null;
  });
  // Já deixa a imagem baixada para quando o Perfil abrir.
  if (link) Image.prefetch(link).catch(() => undefined);
  return link;
}

async function buscarPerfilServidor(userId: string): Promise<Perfil> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, nome, sobrenome, telefone, foto_url')
    .eq('id', userId)
    .maybeSingle();
  falhar(error);
  const perfil = (data as Perfil | null) ?? { id: userId, nome: null, sobrenome: null, telefone: null, foto_url: null };
  return { ...perfil, foto_url: await linkDaFoto(perfil.foto_url) };
}

export async function buscarPerfil(userId: string): Promise<Perfil> {
  return comCacheRapido(await chaveCache('perfil'), () => buscarPerfilServidor(userId));
}

async function salvarPerfilServidor(
  userId: string,
  dados: { nome: string; sobrenome: string; telefone: string },
): Promise<void> {
  const { error } = await supabase.from('profiles').upsert({ id: userId, ...dados });
  falhar(error);

  // Mantém o nome também na sessão (usado na saudação da Carteira).
  await supabase.auth
    .updateUser({ data: { nome: dados.nome, sobrenome: dados.sobrenome } })
    .catch(() => undefined);
}

/** Abre a galeria, envia a imagem para o bucket privado e devolve um link temporário (ou null se cancelou). */
async function escolherEEnviarFotoServidor(userId: string): Promise<string | null> {
  if (!(await pedirAcessoGaleria())) return null;

  const resultado = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });
  if (resultado.canceled || resultado.assets.length === 0) return null;

  const resposta = await fetch(resultado.assets[0].uri);
  const arquivo = await resposta.arrayBuffer();

  // Nome novo a cada troca: assim nenhum aparelho mostra a foto antiga guardada em cache.
  const caminho = `${userId}/avatar-${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from('avatars')
    .upload(caminho, arquivo, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: true });
  falhar(error);

  // O banco guarda só o caminho; o link é gerado na hora de mostrar.
  const { error: erroPerfil } = await supabase
    .from('profiles')
    .upsert({ id: userId, foto_url: caminho });
  falhar(erroPerfil);

  // Apaga as fotos anteriores (sem travar a troca se falhar).
  const { data: antigas } = await supabase.storage.from('avatars').list(userId, { limit: 100 });
  const remover = (antigas ?? []).map((a) => `${userId}/${a.name}`).filter((c) => c !== caminho);
  if (remover.length > 0) await supabase.storage.from('avatars').remove(remover).catch(() => undefined);

  return linkDaFoto(caminho);
}

// --- Conta -----------------------------------------------------------------

/** Apaga arquivos, dados e o próprio usuário. Ação definitiva. */
async function excluirMinhaContaServidor(userId: string): Promise<void> {
  // Confere antes de apagar os arquivos: o banco recusa a exclusão sem um código recente.
  const { data: confirmado, error: erroConfirmacao } = await supabase.rpc('confirmacao_recente');
  falhar(erroConfirmacao);
  if (!confirmado) throw new Error('A confirmação expirou. Peça um novo código.');

  for (const bucket of ['avatars', 'comprovantes']) {
    const { data } = await supabase.storage.from(bucket).list(userId, { limit: 1000 });
    if (data && data.length > 0) {
      await supabase.storage.from(bucket).remove(data.map((arquivo) => `${userId}/${arquivo.name}`));
    }
  }

  const { error } = await supabase.rpc('excluir_minha_conta');
  falhar(error);

  // A conta já não existe: apenas limpa a sessão local.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
}

// --- Escritas (limpam o cache) ---------------------------------------------

export const criarCategoria = comInvalidacao(criarCategoriaServidor);
export const renomearCategoria = comInvalidacao(renomearCategoriaServidor);
export const excluirCategoria = comInvalidacao(excluirCategoriaServidor);
export const criarMovimentacao = comInvalidacao(criarMovimentacaoServidor);
export const editarMovimentacao = comInvalidacao(editarMovimentacaoServidor);
export const excluirMovimentacao = comInvalidacao(excluirMovimentacaoServidor);
export const criarMeta = comInvalidacao(criarMetaServidor);
export const editarMeta = comInvalidacao(editarMetaServidor);
export const excluirMeta = comInvalidacao(excluirMetaServidor);
export const aportarMeta = comInvalidacao(aportarMetaServidor);
export const criarOrcamento = comInvalidacao(criarOrcamentoServidor);
export const editarOrcamento = comInvalidacao(editarOrcamentoServidor);
export const excluirOrcamento = comInvalidacao(excluirOrcamentoServidor);
export const criarRecorrencia = comInvalidacao(criarRecorrenciaServidor);
export const editarRecorrencia = comInvalidacao(editarRecorrenciaServidor);
export const excluirRecorrencia = comInvalidacao(excluirRecorrenciaServidor);
export const salvarPerfil = comInvalidacao(salvarPerfilServidor);
export const escolherEEnviarFoto = comInvalidacao(escolherEEnviarFotoServidor);
export const excluirMinhaConta = comInvalidacao(excluirMinhaContaServidor);
