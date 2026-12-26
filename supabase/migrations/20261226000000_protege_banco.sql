-- ================================================================
-- MarIA — Protege o banco e corrige perfis
--
-- ANTES DE RODAR: confira que SUPABASE_SERVICE_KEY (chave service_role) está
-- definida na Vercel. Depois desta migração só essa chave lê e grava; com a
-- chave pública (anon) o site inteiro para de salvar.
-- Confira em https://SEU-SITE/trpc/healthcheck: "chaveDoBanco" tem que ser "ok".
--
-- Pode ser executada mais de uma vez. Não apaga nenhum dado.
-- ================================================================

BEGIN;

-- ── 1. Lista de espera ──────────────────────────────────────────
-- A migração anterior tinha um erro de sintaxe e pode nunca ter criado a tabela.
CREATE TABLE IF NOT EXISTS public.waitlist (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  email       text        NOT NULL UNIQUE,
  segment     text        NOT NULL DEFAULT 'Não informado',
  status      text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ── 2. Limite de uso (evita abuso da IA, que é paga por chamada) ─
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key      text        PRIMARY KEY,
  hits     integer     NOT NULL,
  reset_at timestamptz NOT NULL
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
  v_hits integer;
BEGIN
  INSERT INTO public.rate_limits AS r (key, hits, reset_at)
  VALUES (p_key, 1, now() + make_interval(secs => p_window_seconds))
  ON CONFLICT (key) DO UPDATE SET
    hits     = CASE WHEN r.reset_at <= now() THEN 1 ELSE r.hits + 1 END,
    reset_at = CASE WHEN r.reset_at <= now() THEN excluded.reset_at ELSE r.reset_at END
  RETURNING r.hits INTO v_hits;

  -- Limpeza ocasional do que já venceu.
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limits WHERE reset_at < now() - interval '1 day';
  END IF;

  RETURN v_hits <= p_max;
END;
$$;

-- ── 3. Fecha o acesso direto às tabelas ─────────────────────────
-- As políticas antigas liberavam leitura e escrita para qualquer pessoa com a
-- chave pública, que fica visível no site. O navegador não usa as tabelas (só o
-- login); quem lê e grava é o backend, com a chave service_role.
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
      SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = v_table
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', v_policy, v_table);
    END LOOP;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', v_table);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_table);
  END LOOP;
END;
$$;

-- ── 4. Funções: só o backend pode chamar ────────────────────────
ALTER FUNCTION public.create_story_with_credit(uuid, uuid, text, text) SET search_path = '';
REVOKE ALL ON FUNCTION public.create_story_with_credit(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_story_with_credit(uuid, uuid, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

-- ── 5. Clientes que foram gravados como jornalistas ─────────────
-- O site criava toda conta nova como "journalist". Jornalista de verdade sempre
-- tem veículo (campo obrigatório no cadastro).
UPDATE public.users
SET role = 'user', name = CASE WHEN name = 'Jornalista' THEN 'Empreendedor' ELSE name END
WHERE role = 'journalist' AND "openId" IS NOT NULL AND outlet IS NULL;

-- ── 6. Liga o administrador ao login dele ───────────────────────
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
