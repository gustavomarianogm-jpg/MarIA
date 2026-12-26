import { z } from 'zod';
import { router, publicProcedure } from '../trpc';
import { supabase } from '../supabase';
import { enforceLimit, visitorKey, HOUR } from '../rateLimit';

const UNIQUE_VIOLATION = '23505';
const TOO_MANY = 'Muitos cadastros seguidos. Tente de novo mais tarde.';

const name = z.string().trim().min(2, 'Nome muito curto.').max(120, 'Nome muito longo.');
const email = z.string().trim().toLowerCase().email('E-mail inválido.').max(200);
const optionalText = z.string().trim().max(120).optional();

const saveFailed = (context: string, detail: string) => {
  console.error(`[WAITLIST] ${context}:`, detail);
  return new Error('Não consegui salvar seu cadastro agora. Tente de novo em alguns minutos.');
};

export const waitlistRouter = router({
  // Adiciona um inscrito
  add: publicProcedure
    .input(z.object({ name, email, segment: optionalText }))
    .mutation(async ({ ctx, input }) => {
      await enforceLimit(`cadastro:${visitorKey(ctx.req)}`, 20, HOUR, TOO_MANY);

      const { error } = await supabase.from('waitlist').insert({
        name: input.name,
        email: input.email,
        segment: input.segment || 'Não informado',
        status: 'confirmed',
      });

      if (error?.code === UNIQUE_VIOLATION) return { ok: true, duplicate: true };
      if (error) throw saveFailed('Erro ao salvar inscrito', error.message);
      return { ok: true, duplicate: false };
    }),

  // Cadastra jornalista diretamente (público, sem login)
  registerJournalist: publicProcedure
    .input(
      z.object({
        name,
        email,
        outlet: z.string().trim().min(2, 'Veículo é obrigatório.').max(120),
        tags: z
          .array(z.string().trim().min(1).max(40))
          .min(1, 'Selecione pelo menos uma editoria.')
          .max(5, 'Selecione no máximo 5 editorias.'),
        city: optionalText,
        state: optionalText,
      })
    )
    .mutation(async ({ ctx, input }) => {
      await enforceLimit(`cadastro:${visitorKey(ctx.req)}`, 20, HOUR, TOO_MANY);

      const { error } = await supabase.from('users').insert({
        name: input.name,
        email: input.email,
        role: 'journalist',
        outlet: input.outlet,
        tags: input.tags.map((t) => t.toLowerCase()),
        city: input.city || null,
        state: input.state || null,
      });

      if (error?.code === UNIQUE_VIOLATION) return { ok: true, duplicate: true };
      if (error) throw saveFailed('Erro ao salvar jornalista', error.message);
      return { ok: true, duplicate: false };
    }),
});
