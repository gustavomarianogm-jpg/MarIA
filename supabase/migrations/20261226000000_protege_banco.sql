-- ================================================================
-- MarIA — Completa a estrutura, protege o banco e corrige perfis
--
-- Serve para os dois formatos de banco que existem hoje: o criado pelos arquivos
-- desta pasta e o de produção (maria-production), criado à parte, onde a tabela
-- users não tem as colunas que o site usa.
--
-- ANTES DE RODAR: confira que SUPABASE_SERVICE_KEY (chave service_role) está
-- definida na Vercel. Depois desta migração só essa chave lê e grava; com a
-- chave pública (anon) o site inteiro para de salvar.
-- Confira em https://SEU-SITE/trpc/healthcheck: "chaveDoBanco" tem que ser "ok".
--
-- Pode ser executada mais de uma vez. Só acrescenta: não apaga dados nem tabelas.
-- ================================================================

BEGIN;

-- ── 1. Colunas que o site usa e o banco de produção não tem ─────
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS "openId" text UNIQUE,
  ADD COLUMN IF NOT EXISTS name     text,
  ADD COLUMN IF NOT EXISTS outlet   text,
  ADD COLUMN IF NOT EXISTS beat     text,
  ADD COLUMN IF NOT EXISTS city     text,
  ADD COLUMN IF NOT EXISTS state    text,
  ADD COLUMN IF NOT EXISTS tags     text[] DEFAULT '{}';

-- Jornalista se cadastra pelo formulário, sem login: a linha precisa de um id
-- próprio e não pode depender de existir conta em auth.users.
ALTER TABLE public.users ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_id_fkey;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('user', 'client', 'curator', 'admin', 'journalist'));

DO $$
DECLARE
  v_tenant uuid;
BEGIN
  -- Um e-mail, um perfil.
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
    WHERE i.indrelid = 'public.users'::regclass
      AND i.indisunique AND i.indnatts = 1 AND a.attname = 'email'
  ) THEN
    CREATE UNIQUE INDEX users_email_unico ON public.users (email);
  END IF;

  -- Em produção todo usuário pertence a uma organização (tenant); o site só tem uma.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'tenant_id'
  ) THEN
    EXECUTE 'SELECT id FROM public.tenants ORDER BY (slug = ''maria'') DESC, created_at LIMIT 1'
      INTO v_tenant;
    IF v_tenant IS NULL THEN
      RAISE EXCEPTION 'Nenhuma organização em public.tenants: crie a "maria" antes de continuar.';
    END IF;
    EXECUTE format('ALTER TABLE public.users ALTER COLUMN tenant_id SET DEFAULT %L::uuid', v_tenant);
  END IF;
END;
$$;

-- Administrador: criado aqui se ainda não existir; o passo 7 liga ao login.
INSERT INTO public.users (email, name, role)
SELECT 'mariapress.comunica@gmail.com', 'Maria (Admin)', 'admin'
WHERE NOT EXISTS (
  SELECT 1 FROM public.users WHERE lower(email) = 'mariapress.comunica@gmail.com'
);

-- Grava a pauta e desconta 1 crédito juntos: ou os dois acontecem, ou nenhum.
CREATE OR REPLACE FUNCTION public.create_story_with_credit(
  p_user_id uuid,
  p_conversation_id uuid,
  p_title text,
  p_content text
) RETURNS uuid AS $$
DECLARE
  v_story_id uuid;
  v_balance integer;
BEGIN
  -- 1. Verifica saldo e bloqueia a linha (Evita Race Conditions)
  SELECT balance INTO v_balance FROM public.credits WHERE "userId" = p_user_id FOR UPDATE;
  
  IF v_balance IS NULL OR v_balance <= 0 THEN
    RAISE EXCEPTION 'Saldo insuficiente';
  END IF;

  -- 2. Debita na tabela snapshot de créditos
  UPDATE public.credits
  SET balance = balance - 1, "totalUsed" = "totalUsed" + 1
  WHERE "userId" = p_user_id;

  -- 3. Registra no ledger imutável de histórico
  INSERT INTO public.credits_log ("userId", amount, action)
  VALUES (p_user_id, -1, 'generate_release');

  -- 4. Insere a pauta gerada
  INSERT INTO public.stories ("userId", "conversationId", title, content, status)
  VALUES (p_user_id, p_conversation_id, p_title, p_content, 'review')
  RETURNING id INTO v_story_id;

  RETURN v_story_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── 2. Lista de espera ──────────────────────────────────────────
-- A migração anterior tinha um erro de sintaxe e pode nunca ter criado a tabela.
CREATE TABLE IF NOT EXISTS public.waitlist (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  email       text        NOT NULL UNIQUE,
  segment     text        NOT NULL DEFAULT 'Não informado',
  status      text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ── 3. Limite de uso (evita abuso da IA, que é paga por chamada) ─
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key          text        PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  count        integer     NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key text,
  p_max integer,
  p_window_seconds integer
) RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_window interval := make_interval(secs => p_window_seconds);
  v_count  integer;
BEGIN
  INSERT INTO public.rate_limits AS r (key, window_start, count)
  VALUES (p_key, now(), 1)
  ON CONFLICT (key) DO UPDATE SET
    count        = CASE WHEN r.window_start <= now() - v_window THEN 1 ELSE r.count + 1 END,
    window_start = CASE WHEN r.window_start <= now() - v_window THEN now() ELSE r.window_start END
  RETURNING r.count INTO v_count;

  -- Limpeza ocasional do que já venceu (o maior limite é de 1 dia).
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limits WHERE window_start < now() - interval '2 days';
  END IF;

  RETURN v_count <= p_max;
END;
$$;

-- ── 4. Fecha o acesso direto às tabelas ─────────────────────────
-- A chave pública fica visível no site. O navegador não usa as tabelas (só o
-- login); quem lê e grava é o backend, com a chave service_role. As políticas que
-- liberavam tudo para todos são apagadas; as que restringem por dono ficam.
DO $$
DECLARE
  v_table  text;
  v_policy text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'users', 'credits', 'credits_log', 'conversations', 'messages', 'stories',
    'matches', 'waitlist', 'sessions', 'app_state', 'rate_limits'
  ] LOOP
    CONTINUE WHEN to_regclass(format('public.%I', v_table)) IS NULL;

    FOR v_policy IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = v_table
        AND (qual = 'true' OR with_check = 'true')
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', v_policy, v_table);
    END LOOP;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', v_table);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_table);
  END LOOP;
END;
$$;

-- Deixava a pessoa trocar o próprio papel para admin.
DROP POLICY IF EXISTS "users_update_own" ON public.users;

-- ── 5. Funções: só o backend pode chamar ────────────────────────
ALTER FUNCTION public.create_story_with_credit(uuid, uuid, text, text)
  SECURITY INVOKER SET search_path = '';
REVOKE ALL ON FUNCTION public.create_story_with_credit(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_story_with_credit(uuid, uuid, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

-- ── 6. Clientes que foram gravados como jornalistas ─────────────
-- O site criava toda conta nova como "journalist". Jornalista de verdade sempre
-- tem veículo (campo obrigatório no cadastro).
UPDATE public.users
SET role = 'user', name = CASE WHEN name = 'Jornalista' THEN 'Empreendedor' ELSE name END
WHERE role = 'journalist' AND "openId" IS NOT NULL AND outlet IS NULL;

-- ── 7. Liga o administrador ao login dele ───────────────────────
-- A linha do admin foi criada antes do primeiro acesso e nunca foi ligada à conta,
-- então o painel recusava a entrada. Se nada mudar aqui, entre uma vez no site com
-- o e-mail do admin e rode de novo.
UPDATE public.users u
SET "openId" = a.id::text
FROM auth.users a
WHERE u.role = 'admin'
  AND u."openId" IS NULL
  AND lower(a.email) = lower(u.email)
  AND a.email_confirmed_at IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.users o WHERE o."openId" = a.id::text OR o.id = a.id
  );

COMMIT;
