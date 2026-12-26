"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = handler;
const fetch_1 = require("@trpc/server/adapters/fetch");
const router_1 = require("./router");
const trpc_1 = require("./trpc");
// O mesmo limite do express.json em index.ts.
const MAX_BODY_BYTES = 512 * 1024;
/** A API na Netlify. Sem CORS de propósito: lá o site e a API têm o mesmo endereço. */
async function handler(req, context) {
    if (Number(req.headers.get('content-length')) > MAX_BODY_BYTES) {
        return Response.json({ error: 'Texto grande demais.' }, { status: 413 });
    }
    // Endereço usado nos links dos e-mails.
    process.env.FRONTEND_URL ||= context.site?.url || new URL(req.url).origin;
    return (0, fetch_1.fetchRequestHandler)({
        endpoint: '/trpc',
        req,
        router: router_1.appRouter,
        createContext: () => (0, trpc_1.buildContext)({
            authorization: req.headers.get('authorization'),
            // Informado pela Netlify. O x-forwarded-for pode ser forjado pelo visitante,
            // que assim escaparia do limite de uso da IA.
            ip: context.ip || 'desconhecido',
        }),
    });
}
