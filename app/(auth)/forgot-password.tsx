import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Alert } from '@/lib/alerta';
import { Botao, Campo, CampoSenha, MensagemErro, RequisitosSenha, TelaFormulario } from '@/components/ui';
import { MENSAGEM_SENHA_FRACA, senhaForte } from '@/lib/senha';
import { criarClienteTemporario, supabase } from '@/lib/supabase';
import { useTema } from '@/lib/theme';

type Etapa = 'email' | 'codigo' | 'senha';

function traduzir(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes('expired') || m.includes('invalid')) return 'Código inválido ou expirado. Peça um novo código.';
  if (m.includes('security purposes') || m.includes('rate')) return 'Aguarde um pouco antes de tentar de novo.';
  if (m.includes('different')) return 'A nova senha precisa ser diferente da anterior.';
  if (m.includes('password')) return MENSAGEM_SENHA_FRACA;
  return mensagem;
}

/**
 * Recuperação de senha em três etapas: e-mail, código recebido e nova senha
 * (veja o README para ajustar o modelo do e-mail).
 */
export default function EsqueciSenha() {
  const { cores } = useTema();
  const router = useRouter();
  const [cliente] = useState(criarClienteTemporario);
  const [etapa, setEtapa] = useState<Etapa>('email');
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  /** Mostra o carregamento e o erro (se houver). Devolve true quando deu certo. */
  async function executar(acao: () => Promise<{ error: { message: string } | null }>): Promise<boolean> {
    setCarregando(true);
    setErro(null);
    const { error } = await acao();
    setCarregando(false);
    setErro(error ? traduzir(error.message) : null);
    return !error;
  }

  async function enviarCodigo() {
    if (!(await executar(() => cliente.auth.resetPasswordForEmail(email.trim())))) return;
    setCodigo('');
    setEtapa('codigo');
  }

  async function validarCodigo() {
    const ok = await executar(() =>
      cliente.auth.verifyOtp({ email: email.trim(), token: codigo.trim(), type: 'recovery' }),
    );
    if (ok) setEtapa('senha');
  }

  async function salvar() {
    if (!(await executar(() => cliente.auth.updateUser({ password: senha })))) return;
    // Senha gravada: agora sim entra no app com a sessão aberta pelo código.
    const { data } = await cliente.auth.getSession();
    const { error } = data.session
      ? await supabase.auth.setSession(data.session)
      : { error: new Error('Sessão expirada') };
    Alert.alert('Pronto!', error ? 'Sua senha foi alterada. Entre com a nova senha.' : 'Sua senha foi alterada.');
    if (error) router.replace('/login');
  }

  const instrucao = {
    email: 'Enviaremos um código de verificação para o seu e-mail.',
    codigo: `Se houver uma conta com ${email.trim()}, você receberá um código. Digite-o abaixo para continuar.`,
    senha: 'Código confirmado. Escolha sua nova senha.',
  }[etapa];

  return (
    <TelaFormulario margemTopo>
      <View style={{ marginTop: 8, marginBottom: 8, gap: 4 }}>
        <Text style={{ color: cores.texto, fontSize: 28, fontWeight: '800' }}>Recuperar senha</Text>
        <Text style={{ color: cores.suave }}>{instrucao}</Text>
      </View>

      {erro ? <MensagemErro texto={erro} /> : null}

      {etapa === 'email' ? (
        <>
          <Campo
            rotulo="E-mail"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoComplete="email"
          />
          <Botao texto="Enviar código" onPress={enviarCodigo} carregando={carregando} desabilitado={!email.trim()} />
        </>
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
          <Botao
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
          <CampoSenha
            rotulo="Nova senha"
            value={senha}
            onChangeText={setSenha}
            autoComplete="new-password"
            obrigatorio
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
          <Botao
            texto="Redefinir senha"
            onPress={salvar}
            carregando={carregando}
            desabilitado={!senhaForte(senha) || senha !== confirmar}
          />
        </>
      ) : null}

      <Link href="/login" style={{ color: cores.primaria, fontWeight: '600', textAlign: 'center' }}>
        Voltar ao login
      </Link>
    </TelaFormulario>
  );
}
