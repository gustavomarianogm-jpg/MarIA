"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.waitlistRouter = void 0;
const zod_1 = require("zod");
const trpc_1 = require("../trpc");
const supabase_1 = require("../supabase");
const rateLimit_1 = require("../rateLimit");
const UNIQUE_VIOLATION = '23505';
const TOO_MANY = 'Muitos cadastros seguidos. Tente de novo mais tarde.';
const name = zod_1.z.string().trim().min(2, 'Nome muito curto.').max(120, 'Nome muito longo.');
const email = zod_1.z.string().trim().toLowerCase().email('E-mail inválido.').max(200);
const optionalText = zod_1.z.string().trim().max(120).optional();
const saveFailed = (context, detail) => {
    console.error(`[WAITLIST] ${context}:`, detail);
    return new Error('Não consegui salvar seu cadastro agora. Tente de novo em alguns minutos.');
};
exports.waitlistRouter = (0, trpc_1.router)({
    // Adiciona um inscrito
    add: trpc_1.publicProcedure
        .input(zod_1.z.object({ name, email, segment: optionalText }))
        .mutation(async ({ ctx, input }) => {
        await (0, rateLimit_1.enforceLimit)(`cadastro:${(0, rateLimit_1.visitorKey)(ctx.req)}`, 20, rateLimit_1.HOUR, TOO_MANY);
        const { error } = await supabase_1.supabase.from('waitlist').insert({
            name: input.name,
            email: input.email,
            segment: input.segment || 'Não informado',
            status: 'confirmed',
        });
        if (error?.code === UNIQUE_VIOLATION)
            return { ok: true, duplicate: true };
        if (error)
            throw saveFailed('Erro ao salvar inscrito', error.message);
        return { ok: true, duplicate: false };
    }),
    // Cadastra jornalista diretamente (público, sem login)
    registerJournalist: trpc_1.publicProcedure
        .input(zod_1.z.object({
        name,
        email,
        outlet: zod_1.z.string().trim().min(2, 'Veículo é obrigatório.').max(120),
        tags: zod_1.z
            .array(zod_1.z.string().trim().min(1).max(40))
            .min(1, 'Selecione pelo menos uma editoria.')
            .max(5, 'Selecione no máximo 5 editorias.'),
        city: optionalText,
        state: optionalText,
    }))
        .mutation(async ({ ctx, input }) => {
        await (0, rateLimit_1.enforceLimit)(`cadastro:${(0, rateLimit_1.visitorKey)(ctx.req)}`, 20, rateLimit_1.HOUR, TOO_MANY);
        const { error } = await supabase_1.supabase.from('users').insert({
            name: input.name,
            email: input.email,
            role: 'journalist',
            outlet: input.outlet,
            tags: input.tags.map((t) => t.toLowerCase()),
            city: input.city || null,
            state: input.state || null,
        });
        if (error?.code === UNIQUE_VIOLATION)
            return { ok: true, duplicate: true };
        if (error)
            throw saveFailed('Erro ao salvar jornalista', error.message);
        return { ok: true, duplicate: false };
    }),
});
