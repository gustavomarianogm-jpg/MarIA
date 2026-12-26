"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.journalistRouter = void 0;
const zod_1 = require("zod");
const server_1 = require("@trpc/server");
const trpc_1 = require("../trpc");
const supabase_1 = require("../supabase");
const rateLimit_1 = require("../rateLimit");
const notify_1 = require("../notify");
exports.journalistRouter = (0, trpc_1.router)({
    /**
     * Jornalista pede o contato da fonte, sem login. A resposta é sempre a mesma e
     * o contato segue por e-mail: assim quem apenas conhece o e-mail de um
     * jornalista não consegue ver os dados do cliente nem descobrir quem é cadastrado.
     */
    acceptMatch: trpc_1.publicProcedure
        .input(zod_1.z.object({
        storyId: zod_1.z.string().uuid('Pauta inválida.'),
        email: zod_1.z.string().trim().toLowerCase().email('E-mail inválido.').max(200),
    }))
        .mutation(async ({ ctx, input }) => {
        await (0, rateLimit_1.enforceLimit)(`interesse:${(0, rateLimit_1.visitorKey)(ctx.req)}`, 20, rateLimit_1.HOUR, 'Muitos pedidos seguidos. Tente de novo mais tarde.');
        const { data: story } = await supabase_1.supabase
            .from('stories')
            .select('id, title, users(name, email)')
            .eq('id', input.storyId)
            .eq('status', 'approved')
            .maybeSingle();
        if (!story) {
            throw new server_1.TRPCError({ code: 'NOT_FOUND', message: 'Esta pauta não está disponível.' });
        }
        const { data: journalist } = await supabase_1.supabase
            .from('users')
            .select('id, name, email, outlet')
            .eq('email', input.email)
            .eq('role', 'journalist')
            .maybeSingle();
        if (!journalist)
            return { ok: true };
        const { data: match } = await supabase_1.supabase
            .from('matches')
            .select('status')
            .eq('storyId', story.id)
            .eq('journalistId', journalist.id)
            .maybeSingle();
        const { error: matchError } = await supabase_1.supabase.from('matches').upsert({
            storyId: story.id,
            journalistId: journalist.id,
            status: 'interested',
            updatedAt: new Date().toISOString(),
        }, { onConflict: 'storyId,journalistId' });
        if (matchError)
            console.error('[JOURNALIST] Erro ao salvar interesse:', matchError.message);
        const owner = story.users;
        // Pauta de visitante não tem dono cadastrado: a equipe faz a ponte.
        await (0, notify_1.sendSourceContact)(journalist, story.title, owner ?? { name: 'Equipe MarIA', email: notify_1.MARIA_PRESS_EMAIL });
        if (owner && match?.status !== 'interested') {
            await (0, notify_1.notifyClientInterest)(owner.email, owner.name, story.title, journalist);
        }
        return { ok: true };
    }),
});
