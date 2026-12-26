"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminProcedure = exports.profileProcedure = exports.protectedProcedure = exports.publicProcedure = exports.router = exports.createContext = void 0;
exports.buildContext = buildContext;
const server_1 = require("@trpc/server");
const zod_1 = require("zod");
const supabase_1 = require("./supabase");
const profile_1 = require("./profile");
/** Quem está chamando. Não depende da hospedagem: serve à Vercel e à Netlify. */
async function buildContext({ authorization, ip }) {
    let user = null;
    // Enviou credencial, mas não deu para confirmar (vencida ou banco fora do ar).
    let authFailed = false;
    if (authorization?.startsWith('Bearer ')) {
        const { data, error } = await supabase_1.supabase.auth.getUser(authorization.substring(7));
        if (data.user && !error)
            user = data.user;
        else
            authFailed = true;
    }
    return { ip, user, authFailed };
}
const createContext = ({ req }) => {
    const forwarded = req.headers['x-forwarded-for'];
    const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0].trim() ||
        req.socket?.remoteAddress ||
        'desconhecido';
    return buildContext({ authorization: req.headers.authorization, ip });
};
exports.createContext = createContext;
const t = server_1.initTRPC.context().create({
    errorFormatter({ shape, error }) {
        // Mostra "E-mail inválido" em vez do JSON técnico da validação.
        if (error.cause instanceof zod_1.ZodError) {
            return { ...shape, message: error.cause.issues[0]?.message ?? 'Dados inválidos.' };
        }
        return shape;
    },
});
exports.router = t.router;
exports.publicProcedure = t.procedure;
exports.protectedProcedure = t.procedure.use(({ ctx, next }) => {
    if (!ctx.user) {
        throw new server_1.TRPCError({ code: 'UNAUTHORIZED', message: 'Entre na sua conta para continuar.' });
    }
    return next({ ctx: { user: ctx.user } });
});
/** Usuário logado, já com a linha dele na tabela users. */
exports.profileProcedure = exports.protectedProcedure.use(async ({ ctx, next }) => next({ ctx: { profile: await (0, profile_1.ensureProfile)(ctx.user) } }));
exports.adminProcedure = exports.protectedProcedure.use(async ({ ctx, next }) => {
    const profile = await (0, profile_1.findProfile)(ctx.user.id);
    if (profile?.role !== 'admin') {
        throw new server_1.TRPCError({ code: 'FORBIDDEN', message: 'Acesso restrito a administradores.' });
    }
    return next({ ctx: { profile } });
});
