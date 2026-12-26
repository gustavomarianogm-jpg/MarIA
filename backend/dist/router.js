"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.appRouter = void 0;
const trpc_1 = require("./trpc");
const waitlist_1 = require("./routers/waitlist");
const user_1 = require("./routers/user");
const stories_1 = require("./routers/stories");
const chat_1 = require("./routers/chat");
const admin_1 = require("./routers/admin");
const matchmaking_1 = require("./routers/matchmaking");
const journalist_1 = require("./routers/journalist");
const supabase_1 = require("./supabase");
// Separado do Express para servir também a hospedagens sem ele (netlify.ts).
exports.appRouter = (0, trpc_1.router)({
    // Abra /trpc/healthcheck no navegador para ver o que falta configurar.
    // Informa só se cada item existe, nunca o valor.
    healthcheck: trpc_1.publicProcedure.query(async () => {
        const { error } = await supabase_1.supabase.from('users').select('id').limit(1);
        if (error)
            console.error('[HEALTHCHECK] Banco indisponível:', error.message);
        const configured = (name) => (process.env[name] ? 'configurado' : 'ausente');
        return {
            status: 'ok',
            timestamp: new Date(),
            banco: error ? 'indisponível' : 'ok',
            chaveDoBanco: (0, supabase_1.serviceKeyStatus)(),
            chaveDaIA: configured('ANTHROPIC_API_KEY'),
            chaveDeEmail: configured('RESEND_API_KEY'),
            remetenteDeEmail: configured('RESEND_FROM'),
            enderecoDoSite: configured('FRONTEND_URL'),
        };
    }),
    waitlist: waitlist_1.waitlistRouter,
    user: user_1.userRouter,
    stories: stories_1.storiesRouter,
    chat: chat_1.chatRouter,
    admin: admin_1.adminRouter,
    matchmaking: matchmaking_1.matchmakingRouter,
    journalist: journalist_1.journalistRouter,
});
