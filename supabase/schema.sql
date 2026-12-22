-- KingCoin: esquema do banco para o Supabase.
-- Cole este arquivo inteiro em Supabase > SQL Editor > New query e execute (Run).
-- É seguro rodar mais de uma vez: quem já tinha a versão anterior só precisa
-- executá-lo de novo para receber as tabelas e funções novas.

-- ---------------------------------------------------------------------------
-- Tipos e tabelas
-- ---------------------------------------------------------------------------

do $$
begin
  create type public.tipo_movimentacao as enum ('RECEITA', 'DESPESA', 'ECONOMIA');
exception
  when duplicate_object then null;
end
$$;

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  nome        text,
  sobrenome   text,
  telefone    text,
  foto_url    text,
  criado_em   timestamptz not null default now()
);

alter table public.profiles add column if not exists sobrenome text;

-- Categorias: user_id nulo = categoria padrão do app; preenchido = personalizada do usuário.
create table if not exists public.categorias (
  id       serial primary key,
  nome     text not null,
  tipo     public.tipo_movimentacao not null,
  user_id  uuid references auth.users (id) on delete cascade
);

alter table public.categorias
  add column if not exists user_id uuid references auth.users (id) on delete cascade;
alter table public.categorias drop constraint if exists categorias_nome_tipo_key;
create unique index if not exists categorias_unicas_idx
  on public.categorias (coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), nome, tipo);

create table if not exists public.movimentacoes (
  id               bigint generated always as identity primary key,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categoria_id     integer not null references public.categorias (id),
  data             date not null,
  valor            numeric(10, 2) not null check (valor > 0),
  descricao        text,
  criado_em        timestamptz not null default now()
);

alter table public.movimentacoes
  add column if not exists comprovante_path text;

create index if not exists movimentacoes_user_data_idx
  on public.movimentacoes (user_id, data desc);

create table if not exists public.metas (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome         text not null default 'Nova Meta',
  valor_meta   numeric(10, 2) not null check (valor_meta > 0),
  valor_atual  numeric(10, 2) not null default 0 check (valor_atual >= 0),
  criado_em    timestamptz not null default now()
);

create index if not exists metas_user_idx on public.metas (user_id);

-- Orçamento mensal por categoria de despesa.
create table if not exists public.orcamentos (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categoria_id  integer not null references public.categorias (id) on delete cascade,
  valor_limite  numeric(10, 2) not null check (valor_limite > 0),
  criado_em     timestamptz not null default now(),
  unique (user_id, categoria_id)
);

-- Transações que se repetem todo mês (salário, aluguel, assinaturas...).
create table if not exists public.recorrencias (
  id                 bigint generated always as identity primary key,
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categoria_id       integer not null references public.categorias (id),
  valor              numeric(10, 2) not null check (valor > 0),
  descricao          text,
  dia_do_mes         smallint not null check (dia_do_mes between 1 and 31),
  inicio             date not null default current_date,
  ativa              boolean not null default true,
  ultimo_mes_gerado  date,
  criado_em          timestamptz not null default now()
);

-- Contas bancárias foram removidas do app: limpa o que versões anteriores criaram.
alter table public.movimentacoes drop column if exists conta_id;
alter table public.recorrencias drop column if exists conta_id;
drop table if exists public.contas;

-- Limites de texto: sem eles, um usuário poderia encher o banco compartilhado.
-- NOT VALID: vale para o que for gravado daqui em diante, sem travar por dados antigos.
alter table public.profiles drop constraint if exists profiles_textos_curtos;
alter table public.profiles add constraint profiles_textos_curtos check (
  char_length(nome) <= 150 and char_length(sobrenome) <= 150
  and char_length(telefone) <= 40 and char_length(foto_url) <= 1000
) not valid;
alter table public.categorias drop constraint if exists categorias_textos_curtos;
alter table public.categorias add constraint categorias_textos_curtos
  check (char_length(nome) <= 100) not valid;
alter table public.movimentacoes drop constraint if exists movimentacoes_textos_curtos;
alter table public.movimentacoes add constraint movimentacoes_textos_curtos
  check (char_length(descricao) <= 500 and char_length(comprovante_path) <= 300) not valid;
alter table public.metas drop constraint if exists metas_textos_curtos;
alter table public.metas add constraint metas_textos_curtos
  check (char_length(nome) <= 150) not valid;
alter table public.recorrencias drop constraint if exists recorrencias_textos_curtos;
alter table public.recorrencias add constraint recorrencias_textos_curtos
  check (char_length(descricao) <= 500) not valid;

-- Limite de linhas por usuário em cada tabela (o número vem do gatilho).
create or replace function public.limitar_linhas()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  total bigint;
begin
  if auth.uid() is null then return null; end if; -- painel do Supabase
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into total using auth.uid();
  if total > tg_argv[0]::bigint then
    raise exception 'Você atingiu o limite de registros desta lista.';
  end if;
  return null;
end;
$$;

create or replace trigger limite_de_linhas after insert on public.movimentacoes
  for each statement execute function public.limitar_linhas('50000');
create or replace trigger limite_de_linhas after insert on public.categorias
  for each statement execute function public.limitar_linhas('500');
create or replace trigger limite_de_linhas after insert on public.metas
  for each statement execute function public.limitar_linhas('500');
create or replace trigger limite_de_linhas after insert on public.orcamentos
  for each statement execute function public.limitar_linhas('500');
create or replace trigger limite_de_linhas after insert on public.recorrencias
  for each statement execute function public.limitar_linhas('500');

-- ---------------------------------------------------------------------------
-- Categorias padrão (as mesmas do KingCoin web)
-- ---------------------------------------------------------------------------

insert into public.categorias (nome, tipo)
select v.nome, v.tipo::public.tipo_movimentacao
from (values
  ('Salário',            'RECEITA'),
  ('Freelance',          'RECEITA'),
  ('Outros Rendimentos', 'RECEITA'),
  ('Aluguel',            'DESPESA'),
  ('Moradia',            'DESPESA'),
  ('Supermercado',       'DESPESA'),
  ('Alimentação',        'DESPESA'),
  ('Restaurante',        'DESPESA'),
  ('Transporte',         'DESPESA'),
  ('Saúde',              'DESPESA'),
  ('Educação',           'DESPESA'),
  ('Lazer',              'DESPESA'),
  ('Outros gastos',      'DESPESA'),
  ('Poupança',           'ECONOMIA'),
  ('Investimentos',      'ECONOMIA')
) as v (nome, tipo)
where not exists (
  select 1
  from public.categorias c
  where c.user_id is null
    and c.nome = v.nome
    and c.tipo = v.tipo::public.tipo_movimentacao
);

-- ---------------------------------------------------------------------------
-- Perfil criado automaticamente quando o usuário se cadastra
-- (aceita o nome vindo do cadastro por e-mail, do Google e da Apple)
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nome, sobrenome)
  values (
    new.id,
    left(coalesce(
      new.raw_user_meta_data ->> 'nome',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ), 150),
    left(new.raw_user_meta_data ->> 'sobrenome', 150)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Funções chamadas pelo app
-- ---------------------------------------------------------------------------

-- Lança as transações recorrentes que já venceram (uma por mês, sem repetir).
-- p_hoje vem do aparelho para respeitar o fuso horário do usuário.
create or replace function public.gerar_recorrencias(p_hoje date)
returns integer
language plpgsql
set search_path = public
as $$
declare
  r record;
  mes date;
  ultimo_dia integer;
  dia_efetivo date;
  total integer := 0;
begin
  -- O fuso do aparelho adianta no máximo um dia em relação ao servidor.
  p_hoje := least(p_hoje, current_date + 1);

  for r in
    select * from public.recorrencias
    where user_id = auth.uid() and ativa
  loop
    if r.ultimo_mes_gerado is null then
      mes := date_trunc('month', r.inicio)::date;
    else
      mes := (r.ultimo_mes_gerado + interval '1 month')::date;
    end if;

    while mes <= date_trunc('month', p_hoje)::date loop
      ultimo_dia := extract(day from (mes + interval '1 month' - interval '1 day'))::integer;
      dia_efetivo := mes + (least(r.dia_do_mes, ultimo_dia) - 1);

      exit when dia_efetivo > p_hoje;

      if dia_efetivo >= r.inicio then
        insert into public.movimentacoes (user_id, categoria_id, data, valor, descricao)
        values (r.user_id, r.categoria_id, dia_efetivo, r.valor, r.descricao);
        total := total + 1;
      end if;

      update public.recorrencias set ultimo_mes_gerado = mes where id = r.id;
      mes := (mes + interval '1 month')::date;
    end loop;
  end loop;

  return total;
end;
$$;

-- true se a sessão foi aberta com um código enviado por e-mail nos últimos 15 minutos.
create or replace function public.confirmacao_recente()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) as m
    where m ->> 'method' = 'otp'
      and (m ->> 'timestamp')::bigint > extract(epoch from now()) - 900
  );
$$;
revoke all on function public.confirmacao_recente() from public, anon;
grant execute on function public.confirmacao_recente() to authenticated;

-- Apaga a conta do usuário logado e, por cascata, todos os dados dele.
-- Só a sessão não basta: exige o código enviado por e-mail.
create or replace function public.excluir_minha_conta()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado';
  end if;
  if not public.confirmacao_recente() then
    raise exception 'Confirme de novo com o código enviado por e-mail.';
  end if;

  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.excluir_minha_conta() from public, anon;
grant execute on function public.excluir_minha_conta() to authenticated;
-- Por padrão o Postgres libera a execução para todos, inclusive quem não entrou na conta.
revoke all on function public.gerar_recorrencias(date) from public, anon;
grant execute on function public.gerar_recorrencias(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Segurança (Row Level Security): cada usuário só enxerga os próprios dados
-- ---------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.categorias     enable row level security;
alter table public.movimentacoes  enable row level security;
alter table public.metas          enable row level security;
alter table public.orcamentos     enable row level security;
alter table public.recorrencias   enable row level security;

drop policy if exists "profiles: ler o próprio"        on public.profiles;
drop policy if exists "profiles: criar o próprio"      on public.profiles;
drop policy if exists "profiles: atualizar o próprio"  on public.profiles;
create policy "profiles: ler o próprio"
  on public.profiles for select to authenticated
  using (id = auth.uid());
create policy "profiles: criar o próprio"
  on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy "profiles: atualizar o próprio"
  on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Categorias: todos veem as padrão; cada um cria, edita e apaga só as próprias.
drop policy if exists "categorias: leitura para logados" on public.categorias;
drop policy if exists "categorias: leitura"              on public.categorias;
drop policy if exists "categorias: criar próprias"       on public.categorias;
drop policy if exists "categorias: editar próprias"      on public.categorias;
drop policy if exists "categorias: apagar próprias"      on public.categorias;
create policy "categorias: leitura"
  on public.categorias for select to authenticated
  using (user_id is null or user_id = auth.uid());
create policy "categorias: criar próprias"
  on public.categorias for insert to authenticated
  with check (user_id = auth.uid());
create policy "categorias: editar próprias"
  on public.categorias for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "categorias: apagar próprias"
  on public.categorias for delete to authenticated
  using (user_id = auth.uid());

-- O id nunca é escolhido por quem chama: ocupar os próximos números travaria a criação para todos.
revoke insert, update on public.categorias from anon, authenticated;
grant insert (nome, tipo, user_id), update (nome) on public.categorias to authenticated;

-- true se a categoria é padrão ou do próprio usuário. As chaves estrangeiras ignoram o RLS:
-- sem esta checagem, dava para usar a categoria de outra pessoa e impedir que ela a apagasse.
create or replace function public.categoria_permitida(p_categoria integer)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.categorias c
    where c.id = p_categoria and (c.user_id is null or c.user_id = auth.uid())
  );
$$;

-- Linhas antigas presas à categoria de outra pessoa passam para uma categoria padrão do mesmo tipo.
update public.movimentacoes m
set categoria_id = (select min(p.id) from public.categorias p where p.user_id is null and p.tipo = c.tipo)
from public.categorias c
where c.id = m.categoria_id and c.user_id <> m.user_id;
update public.recorrencias r
set categoria_id = (select min(p.id) from public.categorias p where p.user_id is null and p.tipo = c.tipo)
from public.categorias c
where c.id = r.categoria_id and c.user_id <> r.user_id;

drop policy if exists "movimentacoes: acesso do dono" on public.movimentacoes;
create policy "movimentacoes: acesso do dono"
  on public.movimentacoes for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.categoria_permitida(categoria_id));

drop policy if exists "metas: acesso do dono" on public.metas;
create policy "metas: acesso do dono"
  on public.metas for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "orcamentos: acesso do dono" on public.orcamentos;
create policy "orcamentos: acesso do dono"
  on public.orcamentos for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.categoria_permitida(categoria_id));

drop policy if exists "recorrencias: acesso do dono" on public.recorrencias;
create policy "recorrencias: acesso do dono"
  on public.recorrencias for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.categoria_permitida(categoria_id));

-- ---------------------------------------------------------------------------
-- Storage
--   avatars:      fotos de perfil (privado; só o dono lê e escreve, o app usa link assinado)
--   comprovantes: fotos de comprovantes (privado; só o dono lê e escreve)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', false)
on conflict (id) do nothing;

-- Projetos criados antes: o bucket era público. Agora só o dono vê a própria foto.
update storage.buckets set public = false where id = 'avatars';

insert into storage.buckets (id, name, public)
values ('comprovantes', 'comprovantes', false)
on conflict (id) do nothing;

-- Só imagens, com tamanho máximo por arquivo.
update storage.buckets
set file_size_limit = 10485760, -- 10 MB
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id in ('avatars', 'comprovantes');

-- Quantidade de arquivos por usuário. SECURITY DEFINER porque uma regra de storage.objects
-- não pode consultar a própria tabela.
create or replace function public.cabe_mais_arquivo(p_bucket text, p_limite integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < p_limite
  from storage.objects o
  where o.bucket_id = p_bucket and o.name like auth.uid()::text || '/%';
$$;
revoke all on function public.cabe_mais_arquivo(text, integer) from public, anon;
grant execute on function public.cabe_mais_arquivo(text, integer) to authenticated;

drop policy if exists "avatars: leitura pública"         on storage.objects;
drop policy if exists "avatars: ler a própria"           on storage.objects;
drop policy if exists "avatars: enviar na própria pasta" on storage.objects;
drop policy if exists "avatars: trocar na própria pasta" on storage.objects;
drop policy if exists "avatars: apagar na própria pasta" on storage.objects;

create policy "avatars: ler a própria"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars: enviar na própria pasta"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
    and public.cabe_mais_arquivo('avatars', 50)
  );

create policy "avatars: trocar na própria pasta"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars: apagar na própria pasta"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "comprovantes: ler os próprios"    on storage.objects;
drop policy if exists "comprovantes: enviar na pasta"    on storage.objects;
drop policy if exists "comprovantes: trocar na pasta"    on storage.objects;
drop policy if exists "comprovantes: apagar na pasta"    on storage.objects;

create policy "comprovantes: ler os próprios"
  on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "comprovantes: enviar na pasta"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'comprovantes' and (storage.foldername(name))[1] = auth.uid()::text
    and public.cabe_mais_arquivo('comprovantes', 1000)
  );

create policy "comprovantes: trocar na pasta"
  on storage.objects for update to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "comprovantes: apagar na pasta"
  on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Faz a API do Supabase enxergar na hora as tabelas e colunas novas.
-- ---------------------------------------------------------------------------

notify pgrst, 'reload schema';
