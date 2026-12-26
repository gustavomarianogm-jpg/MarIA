import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, adminProcedure } from '../trpc';
import { supabase } from '../supabase';
import { normalizeTag } from '../editorias';
import { notifyClientMatch, notifyJournalistsNewMatch } from '../notify';

const MIN_SCORE = 30;

const sameText = (a: string | null, b: string | null) =>
  !!a && !!b && normalizeTag(a) === normalizeTag(b);

export const matchmakingRouter = router({
  // Roda o matchmaking para uma pauta aprovada
  run: adminProcedure
    .input(z.object({ storyId: z.string().uuid() }))
    .mutation(async ({ input }) => {
      const { data: story, error: storyError } = await supabase
        .from('stories')
        .select('id, title, status, tags, targetCity, targetState, users(name, email)')
        .eq('id', input.storyId)
        .maybeSingle();

      if (storyError) throw new Error(storyError.message);
      if (!story) throw new TRPCError({ code: 'NOT_FOUND', message: 'Pauta não encontrada.' });
      if (story.status !== 'approved') {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Aprove a pauta antes de procurar jornalistas.',
        });
      }

      const storyTags = [...new Set(((story.tags as string[] | null) ?? []).map(normalizeTag))];
      if (storyTags.length === 0) {
        return {
          matches: 0,
          top3: [] as string[],
          journalistsNotified: false,
          message: 'A pauta está sem editorias, então nenhum jornalista foi procurado.',
        };
      }

      const { data: journalists, error: journalistError } = await supabase
        .from('users')
        .select('id, name, tags, city, state, email, outlet')
        .eq('role', 'journalist');
      if (journalistError) throw new Error(journalistError.message);

      const results = journalists
        .map((journalist) => {
          const journalistTags = ((journalist.tags as string[] | null) ?? []).map(normalizeTag);
          const common = storyTags.filter((t) => journalistTags.includes(t));
          const locationBonus = sameText(story.targetCity, journalist.city)
            ? 20
            : sameText(story.targetState, journalist.state)
              ? 10
              : 0;
          const score = common.length
            ? Math.min(Math.round((common.length / storyTags.length) * 100) + locationBonus, 100)
            : 0;
          return { journalist, score };
        })
        .filter(({ score }) => score >= MIN_SCORE)
        .sort((a, b) => b.score - a.score);

      if (results.length === 0) {
        return {
          matches: 0,
          top3: [] as string[],
          journalistsNotified: false,
          message: 'Nenhum jornalista cadastrado cobre as editorias desta pauta.',
        };
      }

      const { error: insertError } = await supabase.from('matches').upsert(
        results.map(({ journalist }) => ({
          storyId: story.id,
          journalistId: journalist.id,
          status: 'pending',
        })),
        // Rodar de novo não pode apagar o interesse que um jornalista já demonstrou.
        { onConflict: 'storyId,journalistId', ignoreDuplicates: true }
      );
      if (insertError) throw new Error('Erro ao salvar matches: ' + insertError.message);

      const journalistsEmail = await notifyJournalistsNewMatch(
        results.map(({ journalist }) => journalist),
        story.title,
        story.id
      );

      const owner = story.users as unknown as { name: string; email: string } | null;
      if (owner && journalistsEmail.ok) {
        await notifyClientMatch(
          owner.email,
          owner.name,
          story.title,
          results.slice(0, 5).map(({ journalist, score }) => ({
            name: journalist.name,
            outlet: journalist.outlet,
            score,
          }))
        );
      }

      return {
        matches: results.length,
        top3: results.slice(0, 3).map(({ journalist, score }) => `${journalist.name} (${score}%)`),
        journalistsNotified: journalistsEmail.ok,
        message: null,
      };
    }),

  // Lista matches de uma story
  listByStory: adminProcedure
    .input(z.object({ storyId: z.string().uuid() }))
    .query(async ({ input }) => {
      const { data, error } = await supabase
        .from('matches')
        .select('*, users!journalistId(name, email, outlet, tags)')
        .eq('storyId', input.storyId)
        .order('createdAt', { ascending: false });

      if (error) throw new Error(error.message);
      return data;
    }),
});
