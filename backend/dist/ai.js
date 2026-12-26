"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.askAI = askAI;
const sdk_1 = __importDefault(require("@anthropic-ai/sdk"));
const server_1 = require("@trpc/server");
/**
 * Único lugar que define o modelo de IA. Modelos são aposentados pela Anthropic
 * e passam a responder 404: quando isso acontecer, troque aqui ou defina a
 * variável ANTHROPIC_MODEL na hospedagem.
 */
const DEFAULT_MODEL = 'claude-sonnet-5-6';
const MODEL = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
const unavailable = (message) => new server_1.TRPCError({ code: 'SERVICE_UNAVAILABLE', message });
async function askAI({ system, messages, maxTokens, effort, timeoutMs, maxRetries, }) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
        console.error('[AI] ANTHROPIC_API_KEY não configurada.');
        throw unavailable('A MarIA está fora do ar no momento. Tente de novo mais tarde.');
    }
    const client = new sdk_1.default({ apiKey, timeout: timeoutMs, maxRetries });
    let response;
    try {
        response = await client.beta.messages.create({
            model: MODEL,
            max_tokens: maxTokens,
            output_config: { effort },
            ...(system ? { system } : {}),
            messages,
            // Se o filtro de segurança recusar um pedido legítimo, a própria API tenta
            // outro modelo. Só vale para o modelo padrão, que aceita este recurso.
            ...(MODEL === DEFAULT_MODEL
                ? {
                    betas: ['server-side-fallback-2026-07-01'],
                    fallbacks: 'default',
                }
                : {}),
        });
    }
    catch (err) {
        const status = err instanceof sdk_1.default.APIError ? err.status : undefined;
        console.error(`[AI] Falha na chamada (modelo ${MODEL}, status ${status ?? 'sem resposta'}):`, err instanceof Error ? err.message : err);
        if (status === 429 || status === 529) {
            throw unavailable('Muita gente conversando com a MarIA agora. Tente de novo em um minuto.');
        }
        throw unavailable('A MarIA não conseguiu responder agora. Tente de novo em alguns minutos.');
    }
    if (response.stop_reason === 'refusal') {
        throw new server_1.TRPCError({
            code: 'BAD_REQUEST',
            message: 'A MarIA não pode ajudar com esse assunto. Tente contar a história de outro jeito.',
        });
    }
    // A resposta pode trazer blocos de raciocínio antes do texto.
    const text = response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('')
        .trim();
    if (!text) {
        console.error(`[AI] Resposta sem texto (stop_reason: ${response.stop_reason}).`);
        throw unavailable('A MarIA não conseguiu responder agora. Tente de novo em alguns minutos.');
    }
    return { text, truncated: response.stop_reason === 'max_tokens' };
}
