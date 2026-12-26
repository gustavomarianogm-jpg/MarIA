-- ================================================================
-- MarIA — Políticas RLS Seguras
-- Substitui "Acesso público temporário" por controle real de acesso.
-- O backend usa SUPABASE_SERVICE_KEY (bypass RLS); estas políticas
-- protegem o acesso direto via anon key do frontend.
-- ================================================================

-- ═══════════════════════════════════════
-- Remove políticas permissivas temporárias
-- ═══════════════════════════════════════
DROP POLICY IF EXISTS "Acesso público temporário (read/write)" ON public.users;
DROP POLICY IF EXISTS "Acesso público temporário (read/write)" ON public.credits;
DROP POLICY IF EXISTS "Acesso público temporário (read/write)" ON public.credits_log;
DROP POLICY IF EXISTS "Acesso público temporário (read/write)" ON public.conversations;
DROP POLICY IF EXISTS "Acesso público temporário (read/write)" ON public.messages;
DROP POLICY IF EXISTS "Acesso público temporário (read/write)" ON public.stories;
DROP POLICY IF EXISTS "Acesso público temporário (read/write)" ON public.matches;

-- ═══════════════════════════════════════
-- users: leitura do próprio perfil
-- ═══════════════════════════════════════
CREATE POLICY "users_select_own"
  ON public.users FOR SELECT
  USING (auth.uid() = id);

-- Sem política de UPDATE em users: ela deixaria a pessoa trocar o próprio "role"
-- para admin. Quem altera o perfil é o backend.

-- ═══════════════════════════════════════
-- credits: leitura dos próprios créditos
-- ═══════════════════════════════════════
CREATE POLICY "credits_select_own"
  ON public.credits FOR SELECT
  USING ("userId" = auth.uid());

-- ═══════════════════════════════════════
-- credits_log: leitura do próprio histórico
-- ═══════════════════════════════════════
CREATE POLICY "credits_log_select_own"
  ON public.credits_log FOR SELECT
  USING ("userId" = auth.uid());

-- ═══════════════════════════════════════
-- conversations: acesso às próprias conversas
-- ═══════════════════════════════════════
CREATE POLICY "conversations_select_own"
  ON public.conversations FOR SELECT
  USING ("userId" = auth.uid());

CREATE POLICY "conversations_insert_own"
  ON public.conversations FOR INSERT
  WITH CHECK ("userId" = auth.uid());

CREATE POLICY "conversations_update_own"
  ON public.conversations FOR UPDATE
  USING ("userId" = auth.uid());

-- ═══════════════════════════════════════
-- messages: leitura via conversas próprias
-- ═══════════════════════════════════════
CREATE POLICY "messages_select_own"
  ON public.messages FOR SELECT
  USING (
    "conversationId" IN (
      SELECT id FROM public.conversations WHERE "userId" = auth.uid()
    )
  );

-- ═══════════════════════════════════════
-- stories: leitura das próprias pautas
-- ═══════════════════════════════════════
CREATE POLICY "stories_select_own"
  ON public.stories FOR SELECT
  USING ("userId" = auth.uid());

-- ═══════════════════════════════════════
-- matches: jornalistas lêem seus próprios matches
-- ═══════════════════════════════════════
CREATE POLICY "matches_select_own"
  ON public.matches FOR SELECT
  USING ("journalistId" = auth.uid());
