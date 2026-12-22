import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';

import { apagarSessaoSalva, lerSessaoSalva, limparCache, limparCopias } from './offline';
import { supabase } from './supabase';

type AuthContexto = {
  session: Session | null;
  carregando: boolean;
  /** Sai da conta e limpa o aparelho. false = não deu para encerrar a sessão também no servidor. */
  sair: () => Promise<boolean>;
};

const Contexto = createContext<AuthContexto>({ session: null, carregando: true, sair: async () => true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, definirSession] = useState<Session | null>(null);
  const idAtual = useRef<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  // true quando a sessão veio do aparelho porque não foi possível renová-la (sem internet).
  const sessaoOffline = useRef(false);

  function setSession(nova: Session | null) {
    const id = nova?.user.id ?? null;
    // Sessão encerrada ou trocada: os dados de quem estava antes não ficam no aparelho.
    if (!id || (idAtual.current && idAtual.current !== id)) limparCopias();
    idAtual.current = id;
    definirSession(nova);
  }

  async function sair(): Promise<boolean> {
    await limparCache();
    const { error } = await supabase.auth.signOut().catch((e: unknown) => ({ error: e }));
    if (!error) return true;
    // Sem internet o Supabase pode manter a sessão guardada: apaga aqui para sair de verdade.
    await apagarSessaoSalva();
    setSession(null);
    return false;
  }

  async function carregarSessao() {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (data.session) {
        sessaoOffline.current = false;
        setSession(data.session);
      } else if (error) {
        const salva = await lerSessaoSalva();
        sessaoOffline.current = salva !== null;
        setSession(salva);
      } else {
        setSession(null);
      }
    } catch {
      const salva = await lerSessaoSalva();
      sessaoOffline.current = salva !== null;
      setSession(salva);
    }
  }

  useEffect(() => {
    carregarSessao().finally(() => setCarregando(false));

    const { data } = supabase.auth.onAuthStateChange((evento, novaSession) => {
      // A sessão inicial é tratada por carregarSessao (que sabe lidar com o modo offline).
      if (evento === 'INITIAL_SESSION') return;
      sessaoOffline.current = false;
      setSession(novaSession);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Mantém o token renovado e tenta recuperar a sessão ao voltar para o app.
  useEffect(() => {
    const assinatura = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') {
        supabase.auth.startAutoRefresh();
        if (sessaoOffline.current) carregarSessao();
      } else {
        supabase.auth.stopAutoRefresh();
      }
    });
    return () => assinatura.remove();
  }, []);

  return <Contexto.Provider value={{ session, carregando, sair }}>{children}</Contexto.Provider>;
}

export function useAuth(): AuthContexto {
  return useContext(Contexto);
}
