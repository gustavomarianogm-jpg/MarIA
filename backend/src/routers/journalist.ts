import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, publicProcedure } from '../trpc';
import { supabase } from '../supabase';
import { enforceLimit, visitorKey, HOUR } from '../rateLimit';
import { MARIA_PRESS_EMAIL, notifyClientInterest, sendSourceContact } from '../notify';

type Owner = { name: string; email: string };

export const journalistRouter = router({
  /**
   * Jornalista pede o contato da fonte, sem login. A resposta é sempre a mesma e
   * o contato segue por e-mail: assim quem apenas conhece o e-mail de um
   * jornalista não consegue ver os dados do cliente nem descobrir quem é cadastrado.
   */
  acceptMatch: publicProcedure
    .input(
      z.object({
        storyId: z.string().uuid('Pauta inválida.'),
        email: z.string().trim().toLowerCase().email('E-mail inválido.').max(200),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await enforceLimit(
        `interesse:${visitorKey(ctx.req)}`,
        20,
        HOUR,
        'Muitos pedidos seguidos. Tente de novo mais tarde.'
      );

      const { data: story } = await supabase
        .from('stories')
        .select('id, title, users(name, email)')
        .eq('id', input.storyId)
        .eq('status', 'approved')
        .maybeSingle();
      if (!story) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Esta pauta não está disponível.' });
      }

      const { data: journalist } = await supabase
        .from('users')
        .select('id, name, email, outlet')
        .eq('email', input.email)
        .eq('role', 'journalist')
        .maybeSingle();
      if (!journalist) return { ok: true };

      const { data: match } = await supabase
        .from('matches')
        .select('status')
        .eq('storyId', story.id)
        .eq('journalistId', journalist.id)
        .maybeSingle();

      const { error: matchError } = await supabase.from('matches').upsert(
        {
          storyId: story.id,
          journalistId: journalist.id,
          status: 'interested',
          updatedAt: new Date().toISOString(),
        },
        { onConflict: 'storyId,journalistId' }
      );
      if (matchError) console.error('[JOURNALIST] Erro ao salvar interesse:', matchError.message);

      const owner = story.users as unknown as Owner | null;
      // Pauta de visitante não tem dono cadastrado: a equipe faz a ponte.
      await sendSourceContact(
        journalist,
        story.title,
        owner ?? { name: 'Equipe MarIA', email: MARIA_PRESS_EMAIL }
      );
      if (owner && match?.status !== 'interested') {
        await notifyClientInterest(owner.email, owner.name, story.title, journalist);
      }

      return { ok: true };
    }),
});
