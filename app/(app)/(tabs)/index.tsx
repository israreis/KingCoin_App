import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BarraMeses } from '@/components/BarraMeses';
import { MetaDeslizavel } from '@/components/MetaCartao';
import { TransacaoDeslizavel } from '@/components/TransacaoItem';
import { Botao, Cartao, Carregando, Grade, MensagemErro, Secao, Tela, Vazio } from '@/components/ui';
import {
  excluirMovimentacao,
  gerarRecorrenciasPorTras,
  listarMetas,
  listarMovimentacoes,
  listarMovimentacoesDoMes,
  listarOrcamentos,
} from '@/lib/api';
import { confirmarExclusao, mostrarErro } from '@/lib/dialogos';
import { useAuth } from '@/lib/auth';
import { moeda, paraISO } from '@/lib/format';
import { calcularPeriodo, mesAtual, somarMeses, textoMes } from '@/lib/periodos';
import { gastosPorCategoria, resumo, statusOrcamento, totaisPorTipo } from '@/lib/saldos';
import type { Resumo } from '@/lib/saldos';
import { COR_TIPO, useTema } from '@/lib/theme';
import { useDesktop } from '@/lib/layout';
import { vidro } from '@/components/vidro';
import { useDados } from '@/lib/useDados';
import { useDica } from '@/lib/dicas';
import { chaveAvisoOrcamento, useAvisosOcultos } from '@/lib/avisosOcultos';

const TRANSACOES_DO_MES = 10;
const ULTIMAS_TRANSACOES = 5;
const DIAS_ULTIMAS = 30;

function Variacao({ dados, rotulo }: { dados: Resumo; rotulo: string }) {
  const { cores } = useTema();
  const positivo = dados.variacao >= 0;
  const cor = positivo ? COR_TIPO.RECEITA : COR_TIPO.DESPESA;
  return (
    <View style={estilos.variacao}>
      <Ionicons name={positivo ? 'arrow-up' : 'arrow-down'} size={13} color={cor} />
      <Text style={{ color: cor, fontSize: 12, fontWeight: '700' }}>
        {Math.abs(dados.porcentagem).toFixed(1)}%
      </Text>
      <Text style={{ color: cores.suave, fontSize: 12 }}>{rotulo}</Text>
    </View>
  );
}

export default function Carteira() {
  const { cores } = useTema();
  const { session } = useAuth();
  const router = useRouter();
  const dica = useDica('carteira');
  const avisos = useAvisosOcultos();
  const desktop = useDesktop();
  const [mes, setMes] = useState(() => mesAtual());

  const { dados, carregando, atualizando, erro, atualizar } = useDados(async () => {
    // Lança as recorrências vencidas por trás; se criar algo, a tela se atualiza sozinha.
    gerarRecorrenciasPorTras();

    const limite = new Date();
    limite.setDate(limite.getDate() - DIAS_ULTIMAS);

    const [doMes, doAnterior, ultimas, metas, orcamentos] = await Promise.all([
      listarMovimentacoesDoMes(mes),
      listarMovimentacoesDoMes(somarMeses(mes, -1)),
      listarMovimentacoes({ inicio: paraISO(limite), limite: ULTIMAS_TRANSACOES }),
      listarMetas(),
      listarOrcamentos(),
    ]);

    // O aviso de orçamento é sempre do mês de hoje, qualquer que seja o mês escolhido.
    const esteMes = calcularPeriodo('este_mes');
    const gastos = gastosPorCategoria(await listarMovimentacoes(esteMes));
    const alertasOrcamento = orcamentos
      .map((o) => {
        const status = statusOrcamento(gastos.get(o.categoria_id) ?? 0, o.valor_limite);
        return {
          nome: o.categorias.nome,
          ...status,
          chave: chaveAvisoOrcamento(o.id, status.nivel, esteMes.inicio.slice(0, 7)),
        };
      })
      .filter((o) => o.nivel !== 'ok');

    const totaisAtual = totaisPorTipo(doMes);
    const totaisAnterior = totaisPorTipo(doAnterior);

    return {
      mes,
      previsto: mes > mesAtual(),
      doMes: doMes.slice(0, TRANSACOES_DO_MES),
      alertasOrcamento,
      ultimas,
      metas,
      totais: totaisAtual,
      saldo: resumo(
        totaisAtual.receitas - totaisAtual.despesas,
        totaisAnterior.receitas - totaisAnterior.despesas,
      ),
      investimentos: resumo(totaisAtual.economia, totaisAnterior.economia),
    };
  }, [mes]);

  const nome = (session?.user.user_metadata?.nome as string | undefined)?.split(' ')[0];
  const editar = (id: number) => router.push({ pathname: '/transacao', params: { id: String(id) } });
  const excluir = (id: number) =>
    confirmarExclusao('Excluir movimentação', async () => {
      try {
        await excluirMovimentacao(id);
        atualizar();
      } catch (e) {
        mostrarErro(e);
      }
    });

  // Avisos que o usuário já ocultou não voltam a aparecer.
  const alertasVisiveis = (dados?.alertasOrcamento ?? []).filter((a) => !avisos.ocultos.has(a.chave));

  return (
    <Tela
      titulo={nome ? `Olá, ${nome}` : 'Minha carteira'}
      atualizando={atualizando}
      onAtualizar={atualizar}
    >
      <BarraMeses valor={mes} onChange={setMes} />

      {erro ? <MensagemErro texto={erro} /> : null}
      {carregando && !dados ? <Carregando /> : null}

      {dados ? (
        <>
          <Grade minimo={220} igualar>
          <Cartao estilo={desktop ? estilos.resumo : undefined}>
            <Text style={{ color: cores.suave, fontWeight: '600' }}>
              {dados.previsto ? 'Saldo previsto' : 'Saldo'} · {textoMes(dados.mes)}
            </Text>
            <Text style={[estilos.valorGrande, { color: cores.texto }]}>{moeda(dados.saldo.valor)}</Text>
            <Variacao dados={dados.saldo} rotulo="vs. mês anterior" />
          </Cartao>

          {desktop ? (
            <Cartao estilo={estilos.resumo}>
              <Text style={{ color: cores.suave, fontSize: 12, fontWeight: '600' }}>{dados.previsto ? 'Receitas previstas' : 'Receitas'}</Text>
              <Text style={{ color: COR_TIPO.RECEITA, fontSize: 17, fontWeight: '700' }}>
                {moeda(dados.totais.receitas)}
              </Text>
            </Cartao>
          ) : (
            <View style={estilos.linha}>
              <Cartao estilo={estilos.metade}>
                <Text style={{ color: cores.suave, fontSize: 12, fontWeight: '600' }}>{dados.previsto ? 'Receitas previstas' : 'Receitas'}</Text>
                <Text style={{ color: COR_TIPO.RECEITA, fontSize: 17, fontWeight: '700' }}>
                  {moeda(dados.totais.receitas)}
                </Text>
              </Cartao>
              <Cartao estilo={estilos.metade}>
                <Text style={{ color: cores.suave, fontSize: 12, fontWeight: '600' }}>{dados.previsto ? 'Despesas previstas' : 'Despesas'}</Text>
                <Text style={{ color: COR_TIPO.DESPESA, fontSize: 17, fontWeight: '700' }}>
                  {moeda(dados.totais.despesas)}
                </Text>
              </Cartao>
            </View>
          )}
          {desktop ? (
            <Cartao estilo={estilos.resumo}>
              <Text style={{ color: cores.suave, fontSize: 12, fontWeight: '600' }}>{dados.previsto ? 'Despesas previstas' : 'Despesas'}</Text>
              <Text style={{ color: COR_TIPO.DESPESA, fontSize: 17, fontWeight: '700' }}>
                {moeda(dados.totais.despesas)}
              </Text>
            </Cartao>
          ) : null}

          <Cartao estilo={desktop ? estilos.resumo : undefined}>
            <Text style={{ color: cores.suave, fontWeight: '600' }}>
              Investimentos e economia{dados.previsto ? ' previstos' : ''}
            </Text>
            <Text style={[estilos.valorMedio, { color: COR_TIPO.ECONOMIA }]}>
              {moeda(dados.investimentos.valor)}
            </Text>
            <Variacao dados={dados.investimentos} rotulo="vs. mês anterior" />
          </Cartao>
          </Grade>

          {alertasVisiveis.length > 0 ? (
            <Pressable onPress={() => router.push('/orcamentos')}>
              <Cartao estilo={{ borderColor: '#f59e0b' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="warning-outline" size={18} color="#f59e0b" />
                  <Text style={{ color: cores.texto, fontWeight: '700', flex: 1 }}>Orçamentos em atenção</Text>
                  <Pressable
                    onPress={() => avisos.ocultar(alertasVisiveis.map((a) => a.chave))}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Ocultar aviso"
                    style={(estado) => [{ padding: 4, borderRadius: 999 }, vidro(estado)]}
                  >
                    <Ionicons name="close" size={20} color={cores.suave} />
                  </Pressable>
                </View>
                {alertasVisiveis.slice(0, 3).map((alerta) => (
                  <Text key={alerta.nome} style={{ color: cores.suave }}>
                    {alerta.nome}: {Math.round(alerta.porcentagem)}% do limite
                  </Text>
                ))}
              </Cartao>
            </Pressable>
          ) : null}

          <View style={[estilos.botao, desktop ? estilos.botaoDesktop : null]}>
            <Botao
              texto="Nova movimentação"
              icone="add-circle-outline"
              onPress={() => router.push('/transacao')}
            />
          </View>

          <View style={estilos.coluna}>
          <Secao titulo="Últimas movimentações" />
          {dados.ultimas.length === 0 ? (
            <Vazio texto="Nenhuma movimentação nos últimos 30 dias." />
          ) : (
            <>
              {dica.mostrar ? (
                <Text style={{ color: cores.suave, fontSize: 13 }}>
                  Dica: deslize um item para a esquerda para editar ou excluir.
                </Text>
              ) : null}
              {dados.ultimas.map((mov, indice) => (
                <TransacaoDeslizavel
                  key={mov.id}
                  mov={mov}
                  onEditar={() => editar(mov.id)}
                  onExcluir={() => excluir(mov.id)}
                  dica={dica.mostrar && indice === 0}
                  onDicaConcluida={dica.concluir}
                />
              ))}
            </>
          )}

          </View>
          <View style={estilos.coluna}>
          <Secao titulo={`Movimentações${dados.previsto ? ' previstas' : ''} · ${textoMes(dados.mes)}`} />
          {dados.doMes.length === 0 ? (
            <Vazio texto="Nenhuma movimentação neste mês." />
          ) : (
            dados.doMes.map((mov) => (
              <TransacaoDeslizavel
                key={mov.id}
                mov={mov}
                onEditar={() => editar(mov.id)}
                onExcluir={() => excluir(mov.id)}
              />
            ))
          )}

          </View>
          <View style={estilos.coluna}>
          <Secao
            titulo="Metas"
            acao={
              <Pressable onPress={() => router.push('/metas')}>
                <Text style={{ color: cores.primaria, fontWeight: '600' }}>Ver todas</Text>
              </Pressable>
            }
          />
          {dados.metas.length === 0 ? (
            <Vazio texto="Você ainda não criou metas." />
          ) : (
            dados.metas.slice(0, 3).map((meta, indice) => (
              <MetaDeslizavel
                key={meta.id}
                meta={meta}
                onAlterada={atualizar}
                dica={dica.mostrar && dados.ultimas.length === 0 && indice === 0}
                onDicaConcluida={dica.concluir}
              />
            ))
          )}
          <Botao
            texto="Nova meta"
            icone="flag-outline"
            variante="contorno"
            onPress={() => router.push('/meta')}
          />
          </View>
        </>
      ) : null}
    </Tela>
  );
}

const estilos = StyleSheet.create({
  valorGrande: { fontSize: 32, fontWeight: '800' },
  valorMedio: { fontSize: 24, fontWeight: '800' },
  variacao: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  linha: { flexDirection: 'row', gap: 12 },
  metade: { flex: 1 },
  coluna: { gap: 14 },
  resumo: { flex: 1 },
  botao: { marginTop: 10, marginBottom: 10 },
  botaoDesktop: { width: '50%', alignSelf: 'center' },
});
