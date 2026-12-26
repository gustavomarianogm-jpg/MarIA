"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.supabase = void 0;
exports.serviceKeyStatus = serviceKeyStatus;
const supabase_js_1 = require("@supabase/supabase-js");
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
// Carrega as variáveis do .env na raiz (acima do backend)
dotenv_1.default.config({ path: path_1.default.resolve(__dirname, '../../.env') });
const supabaseUrl = process.env.SUPABASE_URL || 'https://dummy.supabase.co';
const supabaseKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || 'dummy';
/** Diz se o backend está com a chave de serviço, sem nunca expor o valor. */
function serviceKeyStatus() {
    const key = process.env.SUPABASE_SERVICE_KEY;
    if (!key)
        return 'ausente';
    if (key.startsWith('sb_secret_'))
        return 'ok';
    try {
        const payload = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8'));
        return payload.role === 'service_role' ? 'ok' : 'chave errada';
    }
    catch {
        return 'chave errada';
    }
}
if (serviceKeyStatus() !== 'ok') {
    console.error(`[SUPABASE] SUPABASE_SERVICE_KEY: ${serviceKeyStatus()}. Com o banco protegido (RLS), ` +
        'o backend não consegue ler nem gravar sem a chave service_role.');
}
exports.supabase = (0, supabase_js_1.createClient)(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
        // Com o banco pausado, sem isto a requisição ficaria presa até a hospedagem derrubar a função.
        fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(8000) }),
    },
});
