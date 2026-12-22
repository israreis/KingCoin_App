import { Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DockWeb, abaDoCaminho } from '@/components/DockWeb';
import { buscarPerfil } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BarraAbasProvider } from '@/lib/barraAbas';
import { TelaBloqueio, TelaCoberta, useBiometria } from '@/lib/biometria';
import { useOffline } from '@/lib/offline';
import { useTema } from '@/lib/theme';

export default function AppLayout() {
  const { session } = useAuth();
  const { cores } = useTema();
  const { bloqueado, coberto } = useBiometria();
  const offline = useOffline();
  const insets = useSafeAreaInsets();
  // Na web a barra de navegação também aparece nas telas abertas por cima das abas.
  const abaAtiva = abaDoCaminho(usePathname());

  // Carrega o perfil e a foto ao entrar no app, para a aba Perfil abrir pronta.
  const userId = session?.user.id;
  useEffect(() => {
    if (userId) buscarPerfil(userId).catch(() => undefined);
  }, [userId]);

  if (!session) return null;

  return (
    <BarraAbasProvider>
      <View style={{ flex: 1 }}>
        {/* Bloqueado, o conteúdo por baixo também some para leitores de tela. */}
        <View
          style={{ flex: 1 }}
          accessibilityElementsHidden={bloqueado}
          importantForAccessibility={bloqueado ? 'no-hide-descendants' : 'auto'}
        >
        <Stack
          screenOptions={{
            // Na web cada tela desenha o próprio cabeçalho (logo + título), igual às abas.
            // No celular fica o cabeçalho nativo, com a seta de voltar.
            headerShown: Platform.OS !== 'web',
            headerStyle: { backgroundColor: cores.card },
            headerTintColor: cores.texto,
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: cores.fundo },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="transacao" options={{ title: 'Movimentação' }} />
          <Stack.Screen name="meta" options={{ title: 'Meta' }} />
          <Stack.Screen name="relatorios" options={{ title: 'Relatórios' }} />
          <Stack.Screen name="ajuda" options={{ title: 'Ajuda' }} />
          <Stack.Screen name="orcamentos" options={{ title: 'Orçamentos' }} />
          <Stack.Screen name="orcamento" options={{ title: 'Orçamento' }} />
          <Stack.Screen name="recorrencias" options={{ title: 'Recorrências' }} />
          <Stack.Screen name="recorrencia" options={{ title: 'Recorrência' }} />
          <Stack.Screen name="categorias" options={{ title: 'Suas categorias' }} />
          <Stack.Screen name="categoria" options={{ title: 'Categoria' }} />
          <Stack.Screen name="metas" options={{ title: 'Metas' }} />
          <Stack.Screen name="editar-perfil" options={{ title: 'Editar dados' }} />
          <Stack.Screen name="alterar-email" options={{ title: 'Alterar e-mail' }} />
          <Stack.Screen name="alterar-senha" options={{ title: 'Alterar senha' }} />
          <Stack.Screen name="excluir-conta" options={{ title: 'Excluir conta' }} />
        </Stack>
        </View>

        {Platform.OS === 'web' && abaAtiva ? <DockWeb ativa={abaAtiva} /> : null}

        {offline ? (
          <View pointerEvents="none" style={[estilos.aviso, { bottom: insets.bottom + 96 }]}>
            <Text style={estilos.avisoTexto}>Sem conexão · mostrando dados salvos</Text>
          </View>
        ) : null}

        {bloqueado ? <TelaBloqueio /> : coberto ? <TelaCoberta /> : null}
      </View>
    </BarraAbasProvider>
  );
}

const estilos = StyleSheet.create({
  aviso: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: '#f59e0b',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  avisoTexto: { color: '#1a1200', fontWeight: '700', fontSize: 13 },
});
