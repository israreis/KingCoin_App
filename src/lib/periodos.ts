import type { PeriodoId } from '@/types';

import { MESES_ABREV, isoParaData, paraISO } from './format';

export const PERIODOS: { id: PeriodoId; texto: string }[] = [
  { id: 'este_mes', texto: 'Este mês' },
  { id: 'ultimo_mes', texto: 'Último mês' },
  { id: 'ultimos_3_meses', texto: 'Últimos 3 meses' },
  { id: 'este_ano', texto: 'Este ano' },
];

/** Retorna `{ inicio, fim }` em AAAA-MM-DD. */
export function calcularPeriodo(
  periodo: PeriodoId,
  hoje: Date = new Date(),
): { inicio: string; fim: string } {
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();

  if (periodo === 'ultimo_mes') {
    return {
      inicio: paraISO(new Date(ano, mes - 1, 1)),
      fim: paraISO(new Date(ano, mes, 0)),
    };
  }
  if (periodo === 'ultimos_3_meses') {
    return {
      inicio: paraISO(new Date(ano, mes, hoje.getDate() - 90)),
      fim: paraISO(hoje),
    };
  }
  if (periodo === 'este_ano') {
    return { inicio: paraISO(new Date(ano, 0, 1)), fim: paraISO(hoje) };
  }
  return { inicio: paraISO(new Date(ano, mes, 1)), fim: paraISO(hoje) };
}

// --- Meses (AAAA-MM) ---------------------------------------------------------

export function mesAtual(hoje: Date = new Date()): string {
  return paraISO(hoje).slice(0, 7);
}

export function somarMeses(mes: string, quantidade: number): string {
  const data = isoParaData(`${mes}-01`);
  return mesAtual(new Date(data.getFullYear(), data.getMonth() + quantidade, 1));
}

/** Primeiro e último dia do mês, em AAAA-MM-DD. */
export function intervaloMes(mes: string): { inicio: string; fim: string } {
  const data = isoParaData(`${mes}-01`);
  return {
    inicio: paraISO(data),
    fim: paraISO(new Date(data.getFullYear(), data.getMonth() + 1, 0)),
  };
}

/** "Dez", ou "Jan 27" quando o ano não é o atual. */
export function textoMes(mes: string, hoje: Date = new Date()): string {
  const data = isoParaData(`${mes}-01`);
  const abrev = MESES_ABREV[data.getMonth()];
  const nome = abrev[0].toUpperCase() + abrev.slice(1);
  return data.getFullYear() === hoje.getFullYear() ? nome : `${nome} ${mes.slice(2, 4)}`;
}
