import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { appRouter } from './router';
import { buildContext } from './trpc';

// O mesmo limite do express.json em index.ts.
const MAX_BODY_BYTES = 512 * 1024;

interface NetlifyContext {
  ip?: string;
  site?: { url?: string };
}

/** A API na Netlify. Sem CORS de propósito: lá o site e a API têm o mesmo endereço. */
export default async function handler(req: Request, context: NetlifyContext): Promise<Response> {
  if (Number(req.headers.get('content-length')) > MAX_BODY_BYTES) {
    return Response.json({ error: 'Texto grande demais.' }, { status: 413 });
  }

  // Endereço usado nos links dos e-mails.
  process.env.FRONTEND_URL ||= context.site?.url || new URL(req.url).origin;

  return fetchRequestHandler({
    endpoint: '/trpc',
    req,
    router: appRouter,
    createContext: () =>
      buildContext({
        authorization: req.headers.get('authorization'),
        // Informado pela Netlify. O x-forwarded-for pode ser forjado pelo visitante,
        // que assim escaparia do limite de uso da IA.
        ip: context.ip || 'desconhecido',
      }),
  });
}
