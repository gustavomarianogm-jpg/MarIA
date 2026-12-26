"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const trpcExpress = __importStar(require("@trpc/server/adapters/express"));
const trpc_1 = require("./trpc");
const router_1 = require("./router");
const app = (0, express_1.default)();
const allowedOrigins = [
    'http://localhost:3000',
    'http://localhost:5173',
    'https://mar-ia-mhjz.vercel.app',
    process.env.ALLOWED_ORIGIN,
    process.env.FRONTEND_URL?.replace(/\/+$/, ''),
];
// Prévias da Vercel terminam com o nome da conta. Liberar qualquer *.vercel.app
// deixaria o site de qualquer pessoa chamar esta API.
const PREVIEW_ORIGIN = /^https:\/\/mar-ia-mhjz-[a-z0-9-]+-gustavomarianogm-1800s-projects\.vercel\.app$/;
app.use((0, cors_1.default)((req, callback) => {
    const origin = req.headers.origin;
    const allowed = !!origin && (allowedOrigins.includes(origin) || PREVIEW_ORIGIN.test(origin));
    callback(null, { origin: allowed, credentials: true });
}));
app.use(express_1.default.json({ limit: '512kb' }));
// tRPC endpoint
app.use('/trpc', trpcExpress.createExpressMiddleware({
    router: router_1.appRouter,
    createContext: trpc_1.createContext,
}));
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
exports.default = app;
