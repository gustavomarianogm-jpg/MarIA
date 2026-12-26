import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, profileProcedure, publicProcedure } from '../trpc';
import { supabase } from '../supabase';

export const storiesRouter = router({
  list: profileProcedure.query(async ({ ctx }) => {
    const { data: stories, error } = await supabase
      .from('stories')
      .select('*')
      .eq('userId', ctx.profile.id)
      .order('createdAt', { ascending: false });

    if (error) throw new Error(error.message);

    // Mapeia para o frontend que espera created_at no layout atual
    return stories.map((s) => ({ ...s, created_at: s.createdAt }));
  }),

  // Rota PÚBLICA para jornalistas verem pautas aprovadas (sem login)
  getPublic: publicProcedure
    .input(z.object({ storyId: z.string().uuid() }))
    .query(async ({ input }) => {
      const { data, error } = await supabase
        .from('stories')
        .select('id, title, content, category, targetCity, targetState, createdAt')
        .eq('id', input.storyId)
        .eq('status', 'approved')
        .maybeSingle();

      if (error) console.error('[STORIES] Erro ao buscar pauta pública:', error.message);
      if (!data) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Pauta não encontrada ou ainda em curadoria.',
        });
      }
      return data;
    }),
});
