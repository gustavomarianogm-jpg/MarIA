import express from 'express';
import cors from 'cors';
import * as trpcExpress from '@trpc/server/adapters/express';
import { createContext } from './trpc';
import { appRouter } from './router';

export type { AppRouter } from './router';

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
