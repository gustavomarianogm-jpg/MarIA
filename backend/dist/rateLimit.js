"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DAY = exports.HOUR = void 0;
exports.visitorKey = visitorKey;
exports.enforceLimit = enforceLimit;
const crypto_1 = require("crypto");
const server_1 = require("@trpc/server");
const supabase_1 = require("./supabase");
// Reserva para quando o banco não responde ou a migração ainda não foi aplicada.
// Vale só dentro de uma mesma instância da função, então protege menos.
const memory = new Map();
function consumeInMemory(key, max, windowSeconds) {
    const now = Date.now();
    if (memory.size > 5000) {
        for (const [k, v] of memory)
            if (v.resetAt <= now)
                memory.delete(k);
    }
    const current = memory.get(key);
    if (!current || current.resetAt <= now) {
        memory.set(key, { hits: 1, resetAt: now + windowSeconds * 1000 });
        return max >= 1;
    }
    current.hits += 1;
    return current.hits <= max;
}
/** Identifica o visitante sem guardar o IP dele em texto aberto. */
function visitorKey(req) {
    const forwarded = req.headers['x-forwarded-for'];
    const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0].trim() ||
        req.socket?.remoteAddress ||
        'desconhecido';
    return (0, crypto_1.createHash)('sha256')
        .update(`${process.env.SUPABASE_SERVICE_KEY || 'maria'}:${ip}`)
        .digest('hex')
        .slice(0, 32);
}
async function enforceLimit(key, max, windowSeconds, message) {
    const { data, error } = await supabase_1.supabase.rpc('consume_rate_limit', {
        p_key: key,
        p_max: max,
        p_window_seconds: windowSeconds,
    });
    const allowed = !error && typeof data === 'boolean' ? data : consumeInMemory(key, max, windowSeconds);
    if (!allowed)
        throw new server_1.TRPCError({ code: 'TOO_MANY_REQUESTS', message });
}
exports.HOUR = 60 * 60;
exports.DAY = 24 * exports.HOUR;
