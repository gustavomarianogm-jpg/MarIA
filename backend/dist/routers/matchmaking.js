"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchmakingRouter = void 0;
const zod_1 = require("zod");
const server_1 = require("@trpc/server");
const trpc_1 = require("../trpc");
const supabase_1 = require("../supabase");
const editorias_1 = require("../editorias");
const notify_1 = require("../notify");
const MIN_SCORE = 30;
const sameText = (a, b) => !!a && !!b && (0, editorias_1.normalizeTag)(a) === (0, editorias_1.normalizeTag)(b);
exports.matchmakingRouter = (0, trpc_1.router)({
    // Roda o matchmaking para uma pauta aprovada
    run: trpc_1.adminProcedure
        .input(zod_1.z.object({ storyId: zod_1.z.string().uuid() }))
        .mutation(async ({ input }) => {
        const { data: story, error: storyError } = await supabase_1.supabase
            .from('stories')
            .select('id, title, status, tags, targetCity, targetState, users(name, email)')
            .eq('id', input.storyId)
            .maybeSingle();
        if (storyError)
            throw new Error(storyError.message);
        if (!story)
            throw new server_1.TRPCError({ code: 'NOT_FOUND', message: 'Pauta não encontrada.' });
        if (story.status !== 'approved') {
            throw new server_1.TRPCError({
                code: 'PRECONDITION_FAILED',
                message: 'Aprove a pauta antes de procurar jornalistas.',
            });
        }
        const storyTags = [...new Set((story.tags ?? []).map(editorias_1.normalizeTag))];
        if (storyTags.length === 0) {
            return {
                matches: 0,
                top3: [],
                journalistsNotified: false,
                message: 'A pauta está sem editorias, então nenhum jornalista foi procurado.',
            };
        }
        const { data: journalists, error: journalistError } = await supabase_1.supabase
            .from('users')
            .select('id, name, tags, city, state, email, outlet')
            .eq('role', 'journalist');
        if (journalistError)
            throw new Error(journalistError.message);
        const results = journalists
            .map((journalist) => {
            const journalistTags = (journalist.tags ?? []).map(editorias_1.normalizeTag);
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
                top3: [],
                journalistsNotified: false,
                message: 'Nenhum jornalista cadastrado cobre as editorias desta pauta.',
            };
        }
        const { error: insertError } = await supabase_1.supabase.from('matches').upsert(results.map(({ journalist }) => ({
            storyId: story.id,
            journalistId: journalist.id,
            status: 'pending',
        })), 
        // Rodar de novo não pode apagar o interesse que um jornalista já demonstrou.
        { onConflict: 'storyId,journalistId', ignoreDuplicates: true });
        if (insertError)
            throw new Error('Erro ao salvar matches: ' + insertError.message);
        const journalistsEmail = await (0, notify_1.notifyJournalistsNewMatch)(results.map(({ journalist }) => journalist), story.title, story.id);
        const owner = story.users;
        if (owner && journalistsEmail.ok) {
            await (0, notify_1.notifyClientMatch)(owner.email, owner.name, story.title, results.slice(0, 5).map(({ journalist, score }) => ({
                name: journalist.name,
                outlet: journalist.outlet,
                score,
            })));
        }
        return {
            matches: results.length,
            top3: results.slice(0, 3).map(({ journalist, score }) => `${journalist.name} (${score}%)`),
            journalistsNotified: journalistsEmail.ok,
            message: null,
        };
    }),
    // Lista matches de uma story
    listByStory: trpc_1.adminProcedure
        .input(zod_1.z.object({ storyId: zod_1.z.string().uuid() }))
        .query(async ({ input }) => {
        const { data, error } = await supabase_1.supabase
            .from('matches')
            .select('*, users!journalistId(name, email, outlet, tags)')
            .eq('storyId', input.storyId)
            .order('createdAt', { ascending: false });
        if (error)
            throw new Error(error.message);
        return data;
    }),
});
