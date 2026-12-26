import { router, publicProcedure } from './trpc';
import { waitlistRouter } from './routers/waitlist';
import { userRouter } from './routers/user';
import { storiesRouter } from './routers/stories';
import { chatRouter } from './routers/chat';
import { adminRouter } from './routers/admin';
import { matchmakingRouter } from './routers/matchmaking';
import { journalistRouter } from './routers/journalist';
import { serviceKeyStatus, supabase } from './supabase';

// Separado do Express para servir também a hospedagens sem ele (netlify.ts).
export const appRouter = router({
  // Abra /trpc/healthcheck no navegador para ver o que falta configurar.
  // Informa só se cada item existe, nunca o valor.
  healthcheck: publicProcedure.query(async () => {
    const { error } = await supabase.from('users').select('id').limit(1);
    if (error) console.error('[HEALTHCHECK] Banco indisponível:', error.message);
    const configured = (name: string) => (process.env[name] ? 'configurado' : 'ausente');
    return {
      status: 'ok',
      timestamp: new Date(),
      banco: error ? 'indisponível' : 'ok',
      chaveDoBanco: serviceKeyStatus(),
      chaveDaIA: configured('ANTHROPIC_API_KEY'),
      chaveDeEmail: configured('RESEND_API_KEY'),
      remetenteDeEmail: configured('RESEND_FROM'),
      enderecoDoSite: configured('FRONTEND_URL'),
    };
  }),
  waitlist: waitlistRouter,
  user: userRouter,
  stories: storiesRouter,
  chat: chatRouter,
  admin: adminRouter,
  matchmaking: matchmakingRouter,
  journalist: journalistRouter,
});

export type AppRouter = typeof appRouter;
