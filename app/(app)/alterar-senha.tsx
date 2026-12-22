import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { Alert } from '@/lib/alerta';
import { Botao, BotoesFormulario, Campo, CampoSenha, MensagemErro, RequisitosSenha, TelaFormulario } from '@/components/ui';
import { MENSAGEM_SENHA_FRACA, senhaForte } from '@/lib/senha';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/theme';

function traduzir(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes('expired') || m.includes('invalid')) {
    return 'Código inválido ou expirado. Peça um novo código.';
  }
  if (m.includes('different')) return 'A nova senha precisa ser diferente da atual.';
  if (m.includes('password')) return MENSAGEM_SENHA_FRACA;
  return mensagem;
}

type Etapa = 'enviar' | 'codigo' | 'senha';

/**
 * Troca de senha em três etapas: enviar o código, validar o código e definir a nova senha.
 * Código e senha atual são conferidos no servidor (verifyOtp e signInWithPassword) antes de gravar:
 * o `nonce` e o `current_password` do updateUser dependem da idade da sessão e de opções do painel.
 */
export default function AlterarSenha() {
  const { cores } = useTema();
  const router = useRouter();
  const { session } = useAuth();
  const email = session?.user.email ?? '';
  // Quem só entra com Google ou Apple não tem senha atual para informar.
  const provedores = session?.user.app_metadata.providers as string[] | undefined;
  const temSenha = provedores?.includes('email') ?? true;

  const [etapa, setEtapa] = useState<Etapa>('enviar');
  const [codigo, setCodigo] = useState('');
  const [atual, setAtual] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const igualAtual = temSenha && senha.length > 0 && senha === atual;
  const podeSalvar = (!temSenha || atual.length > 0) && senhaForte(senha) && !igualAtual && senha === confirmar;

  /** Mostra o carregamento e o erro (se houver). Devolve true quando deu certo. */
  async function executar(acao: () => Promise<string | null>): Promise<boolean> {
    setCarregando(true);
    setErro(null);
    const falha = await acao();
    setCarregando(false);
    setErro(falha);
    return !falha;
  }

  async function enviarCodigo() {
    const ok = await executar(async () => {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      return error ? traduzir(error.message) : null;
    });
    if (!ok) return;
    setCodigo('');
    setEtapa('codigo');
  }

  async function validarCodigo() {
    const ok = await executar(async () => {
      const { error } = await supabase.auth.verifyOtp({ email, token: codigo.trim(), type: 'email' });
      return error ? traduzir(error.message) : null;
    });
    if (ok) setEtapa('senha');
  }

  async function salvar() {
    const ok = await executar(async () => {
      if (temSenha) {
        const { error } = await supabase.auth.signInWithPassword({ email, password: atual });
        if (error) {
          return error.message.includes('Invalid login credentials')
            ? 'Senha atual incorreta.'
            : traduzir(error.message);
        }
      }
      const { error } = await supabase.auth.updateUser({ password: senha });
      return error ? traduzir(error.message) : null;
    });
    if (ok) Alert.alert('Pronto', 'Sua senha foi alterada.', [{ text: 'OK', onPress: () => router.back() }]);
  }

  const instrucao = {
    enviar: `Por segurança, vamos enviar um código de confirmação para ${email} antes de trocar a senha.`,
    codigo: `Enviamos um código para ${email}. Digite-o abaixo para continuar.`,
    senha: temSenha ? 'Código confirmado. Informe a senha atual e escolha a nova.' : 'Código confirmado. Escolha sua senha.',
  }[etapa];

  return (
    <TelaFormulario titulo="Alterar senha">
      <Text style={{ color: cores.suave, lineHeight: 21 }}>{instrucao}</Text>

      {erro ? <MensagemErro texto={erro} /> : null}

      {etapa === 'enviar' ? (
        <BotoesFormulario texto="Enviar código" icone="mail-outline" onPress={enviarCodigo} carregando={carregando} />
      ) : null}

      {etapa === 'codigo' ? (
        <>
          <Campo
            rotulo="Código de confirmação"
            obrigatorio
            value={codigo}
            onChangeText={setCodigo}
            keyboardType="number-pad"
            maxLength={8}
            autoComplete="one-time-code"
          />
          <BotoesFormulario
            texto="Validar código"
            onPress={validarCodigo}
            carregando={carregando}
            desabilitado={!codigo.trim()}
          />
          <Botao texto="Reenviar código" variante="contorno" onPress={enviarCodigo} desabilitado={carregando} />
        </>
      ) : null}

      {etapa === 'senha' ? (
        <>
          {temSenha ? (
            <CampoSenha
              rotulo="Senha atual"
              value={atual}
              onChangeText={setAtual}
              autoComplete="current-password"
              obrigatorio
            />
          ) : null}
          <CampoSenha
            rotulo="Nova senha"
            value={senha}
            onChangeText={setSenha}
            autoComplete="new-password"
            obrigatorio
            erro={igualAtual ? 'A nova senha precisa ser diferente da atual.' : null}
          />
          <RequisitosSenha senha={senha} />
          <CampoSenha
            rotulo="Confirmar nova senha"
            value={confirmar}
            onChangeText={setConfirmar}
            autoComplete="new-password"
            obrigatorio
            erro={confirmar && confirmar !== senha ? 'As senhas não conferem.' : null}
            sucesso={confirmar && confirmar === senha ? 'As senhas conferem.' : null}
          />
          <BotoesFormulario texto="Salvar" onPress={salvar} carregando={carregando} desabilitado={!podeSalvar} />
        </>
      ) : null}
    </TelaFormulario>
  );
}
