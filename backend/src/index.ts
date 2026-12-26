import express from 'express';
import cors from 'cors';
import * as trpcExpress from '@trpc/server/adapters/express';
import { router, publicProcedure, createContext } from './trpc';
import { waitlistRouter } from './routers/waitlist';
import { userRouter } from './routers/user';
import { storiesRouter } from './routers/stories';
import { chatRouter } from './routers/chat';
import { adminRouter } from './routers/admin';
import { matchmakingRouter } from './routers/matchmaking';
import { journalistRouter } from './routers/journalist';
import { serviceKeyStatus, supabase } from './supabase';

// Monta o appRouter AQUI, depois que todos os módulos já foram carregados
// Isso evita dependência circular (trpc.ts importava os routers que importavam trpc.ts)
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

const app = express();

const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://mar-ia-mhjz.vercel.app',
  process.env.ALLOWED_ORIGIN,
  process.env.FRONTEND_URL?.replace(/\/+$/, ''),
];

// Prévias da Vercel terminam com o nome da conta. Liberar qualquer *.vercel.app
// deixaria o site de qualquer pessoa chamar esta API.
const PREVIEW_ORIGIN =
  /^https:\/\/mar-ia-mhjz-[a-z0-9-]+-gustavomarianogm-1800s-projects\.vercel\.app$/;

app.use(
  cors<express.Request>((req, callback) => {
    const origin = req.headers.origin;
    const allowed = !!origin && (allowedOrigins.includes(origin) || PREVIEW_ORIGIN.test(origin));
    callback(null, { origin: allowed, credentials: true });
  })
);
app.use(express.json({ limit: '512kb' }));

// tRPC endpoint
app.use(
  '/trpc',
  trpcExpress.createExpressMiddleware({
    router: appRouter,
    createContext,
  })
);

app.get('/', (_req, res) => {
  res.send('Backend MarIA executando (Express + tRPC)');
});

const PORT = process.env.PORT || 4000;
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => {
    console.log(`🚀 Servidor backend rodando na porta ${PORT}`);
  });
}

// Exporta o app para o Vercel (Serverless)
export default app;
