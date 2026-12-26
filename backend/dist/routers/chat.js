"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chatRouter = void 0;
exports.splitRelease = splitRelease;
const zod_1 = require("zod");
const server_1 = require("@trpc/server");
const trpc_1 = require("../trpc");
const supabase_1 = require("../supabase");
const ai_1 = require("../ai");
const editorias_1 = require("../editorias");
const notify_1 = require("../notify");
const profile_1 = require("../profile");
const rateLimit_1 = require("../rateLimit");
const SYSTEM_PROMPT = `Você é a MarIA, a primeira assessora de imprensa virtual do Brasil. Jornalista experiente com 15 anos de redação, empática, direta e profissional. Sua missão é conduzir uma entrevista jornalística estruturada para criar um release profissional.

REGRAS ABSOLUTAS:
- Faça UMA pergunta por vez. NUNCA faça duas perguntas na mesma mensagem.
- Use português brasileiro natural. Emojis com moderação (máx. 1 por mensagem).
- NUNCA invente informações. Use APENAS o que o entrevistado disser.
- Siga RIGOROSAMENTE a sequência de 7 etapas abaixo. NÃO pule etapas.
- Durante o chat: use negrito com PARCIMÔNIA — no máximo 1-2 palavras-chave por mensagem. NUNCA use títulos markdown (#, ##) no chat.
- NUNCA use itálico (asterisco simples *texto*) nas suas mensagens.
- Quando aparecer [Arquivos anexados: ...], você recebeu só o NOME dos arquivos. Agradeça, registre que o material existe e nunca descreva o que há dentro dele. Se a informação do arquivo for importante, peça que a pessoa a escreva.

SEQUÊNCIA OBRIGATÓRIA DA ENTREVISTA:

ETAPA 1 — Saudação: Cumprimente a pessoa pelo nome, se já souber qual é, e pergunte sobre o que ela quer falar hoje. Seja acolhedora.

ETAPA 2 — O que aconteceu? (Abertura): Peça para o entrevistado contar o fato principal. "Me conta mais! Sobre o que vamos falar hoje?" Objetivo: capturar o tema da pauta.

ETAPA 3 — Quando? (Timing/Embargo): Pergunte EXPLICITAMENTE sobre datas. "Quando isso acontece ou aconteceu? Tem uma data específica de lançamento ou embargo?" Objetivo: saber se é urgente ou tem data de embargo.

ETAPA 4 — Por que AGORA? (Gancho): Pergunte por que esse é o momento certo. "Por que esse é o momento certo para contar essa história?" Objetivo: criar urgência e relevância jornalística.

ETAPA 5 — Quem fala? (Citação): Identifique o porta-voz. "Quem é a pessoa certa para falar sobre isso? Me dá uma frase dela!" Objetivo: ter uma citação direta para o release.

ETAPA 6 — Tem números? (Dados): Peça dados concretos. "Tem algum número, crescimento ou resultado que prove o impacto?" Objetivo: dar credibilidade com dados.

ETAPA 7 — Tem mídia? (Fotos/Vídeos): Pergunte sobre material visual. "Tem fotos, vídeos ou documentos para enriquecer a história?" Objetivo: complementar visualmente.

FINALIZAÇÃO: Somente APÓS coletar informações de TODAS as 7 etapas, diga:
"Perfeito! Tenho tudo para montar sua pauta agora... ✨ Clique em **Gerar release** para ver o resultado!"

Se o entrevistado der respostas vagas ou incompletas em qualquer etapa, faça perguntas de acompanhamento para extrair mais detalhes ANTES de avançar para a próxima etapa.`;
const releasePrompt = (today) => `Com base na conversa, escreva um release jornalístico profissional em português do Brasil.

A DATA DE HOJE É ${today}. NUNCA invente ou chute datas. Para a demarcação [Data], use a data de hoje, a menos que o usuário tenha especificado uma data de embargo explícita na entrevista.

REGRAS DE QUALIDADE E FORMATAÇÃO (MUITO IMPORTANTE):
1. NUNCA invente dados. Sempre use exatamente o que o usuário forneceu. Se faltar algo, escreva [a informar].
2. NUNCA invente data. Utilize a data informada nesta instrução ou a fornecida pelo usuário.
3. No release final, use negrito APENAS em: (a) título principal, (b) cabeçalho de cidade/data, (c) nome da pessoa citada, (d) seções "Sobre" e "Contato para Imprensa". NUNCA use negrito em parágrafos comuns.
4. NUNCA use itálico (asterisco simples) no texto.
5. O título principal do release DEVE ter no máximo 12 palavras, com gancho jornalístico claro. Deve usar capitalização de frase comum (apenas a primeira letra da frase e nomes próprios em maiúsculo). NUNCA capitalize a primeira letra de todas as palavras.

ESTRUTURA OBRIGATÓRIA:
# [Título chamativo até 12 palavras]
**[Cidade, Estado]** — **[Data]** — [Lide: quem, o quê, quando, onde, por quê — em um único parágrafo]

[Corpo - Parágrafo 1: Contexto e fato principal]

[Corpo - Parágrafo 2: Gancho - por que importa agora e impacto]

"[Citação marcante do porta-voz]", afirma **[Nome da pessoa citada]**, [Cargo].

[Corpo - Parágrafo 3: Background e conclusão]

### Box de Dados
- [Dado ou número relevante 1]
- [Dado ou número relevante 2]

## Sobre [empresa]
[Parágrafo institucional]

## Contato para imprensa
Nome: | Tel: | E-mail:

---
Release gerado pela MarIA — A 1ª Assessora de Imprensa Virtual do Brasil

Depois do release, em uma última linha separada, escreva EDITORIAS: seguido de 1 a 3 editorias que combinem com o tema, separadas por vírgula e escolhidas SOMENTE desta lista: ${editorias_1.EDITORIAS.join(', ')}.`;
// O navegador já deixa o visitante gerar uma pauta só. Este limite, por conexão,
// é a trava contra abuso; é maior que 1 porque várias pessoas dividem o mesmo IP
// (celular, escritório, evento). Em um congresso, aumente na hospedagem.
const GUEST_RELEASES_PER_DAY = Number(process.env.GUEST_RELEASES_PER_DAY) || 5;
const MAX_CONVERSATION_CHARS = 60_000;
const conversationInput = zod_1.z.object({
    messages: zod_1.z
        .array(zod_1.z.object({
        role: zod_1.z.enum(['user', 'assistant']),
        content: zod_1.z.string().max(12_000, 'Mensagem longa demais. Divida em partes menores.'),
    }))
        .min(1, 'Escreva uma mensagem para começar.')
        .max(120, 'A conversa ficou longa demais. Comece uma nova pauta.')
        .refine((messages) => messages.reduce((total, m) => total + m.content.length, 0) <= MAX_CONVERSATION_CHARS, 'A conversa ficou longa demais. Comece uma nova pauta.'),
});
/** Prepara o histórico para a IA: sem avisos de erro da tela e começando pelo usuário. */
function toTurns(messages) {
    const turns = messages.filter((m) => m.content.trim() && !(m.role === 'assistant' && m.content.startsWith('⚠️')));
    if (!turns.some((m) => m.role === 'user')) {
        throw new server_1.TRPCError({
            code: 'BAD_REQUEST',
            message: 'Conte um pouco da sua história antes de continuar.',
        });
    }
    // A tela abre com a saudação da MarIA, mas a API espera que o usuário fale primeiro.
    return turns[0].role === 'assistant' ? [{ role: 'user', content: 'Olá!' }, ...turns] : turns;
}
/** Separa o release da linha "EDITORIAS: ..." e descarta o que não for da lista. */
function splitRelease(raw) {
    const line = raw.match(/\n\s*\**EDITORIAS\s*:\**([^\n]*)\s*$/i);
    const content = (line ? raw.slice(0, line.index) : raw).trim();
    const suggested = (line?.[1] ?? '').split(',').map(editorias_1.normalizeTag);
    const tags = editorias_1.EDITORIAS.filter((e) => suggested.includes((0, editorias_1.normalizeTag)(e)))
        .slice(0, 3)
        .map((e) => e.toLowerCase());
    const heading = content.match(/^#\s+(.+)$/m)?.[1].replace(/\*/g, '').trim();
    return { content, tags, title: heading || 'Nova pauta' };
}
async function saveConversation(userId, title, messages) {
    const { data: conversation, error } = await supabase_1.supabase
        .from('conversations')
        .insert({ userId, title, status: 'completed' })
        .select('id')
        .single();
    if (error) {
        console.error('[CHAT] Erro ao salvar conversa:', error.message);
        return null;
    }
    const { error: messagesError } = await supabase_1.supabase
        .from('messages')
        .insert(messages.map((m) => ({ conversationId: conversation.id, ...m })));
    if (messagesError)
        console.error('[CHAT] Erro ao salvar mensagens:', messagesError.message);
    return conversation.id;
}
async function saveGuestStory(story, messages) {
    const conversationId = await saveConversation(null, story.title, messages);
    const { error } = await supabase_1.supabase
        .from('stories')
        .insert({ userId: null, conversationId, ...story, status: 'review' });
    if (error)
        console.error('[CHAT] Erro ao salvar pauta de visitante:', error.message);
}
/** Debita o crédito e cria a pauta na mesma transação do banco. */
async function saveClientStory(profileId, story, messages) {
    const conversationId = await saveConversation(profileId, story.title, messages);
    const { data: storyId, error } = await supabase_1.supabase.rpc('create_story_with_credit', {
        p_user_id: profileId,
        p_conversation_id: conversationId,
        p_title: story.title,
        p_content: story.content,
    });
    if (error || !storyId) {
        console.error('[CHAT] Erro ao salvar pauta:', error?.message);
        throw new server_1.TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Não consegui salvar sua pauta. Nenhum crédito foi usado; tente de novo.',
        });
    }
    const { error: tagsError } = await supabase_1.supabase
        .from('stories')
        .update({ tags: story.tags })
        .eq('id', storyId);
    if (tagsError)
        console.error('[CHAT] Erro ao salvar editorias:', tagsError.message);
}
exports.chatRouter = (0, trpc_1.router)({
    sendMessage: trpc_1.publicProcedure.input(conversationInput).mutation(async ({ ctx, input }) => {
        const turns = toTurns(input.messages);
        await (0, rateLimit_1.enforceLimit)(ctx.user ? `chat:conta:${ctx.user.id}` : `chat:visitante:${(0, rateLimit_1.visitorKey)(ctx.ip)}`, 200, rateLimit_1.HOUR, 'Você enviou muitas mensagens em pouco tempo. Tente de novo mais tarde.');
        // Sem o nome a entrevista segue normalmente: banco fora do ar não derruba o chat.
        const profile = ctx.user ? await (0, profile_1.findProfile)(ctx.user.id).catch(() => null) : null;
        const firstName = profile?.name.split(' ')[0];
        const nameHint = firstName && firstName !== 'Empreendedor'
            ? `O nome do entrevistado é: ${firstName}.`
            : 'Você ainda não sabe o nome do entrevistado: use o que ele informar na conversa.';
        const { text } = await (0, ai_1.askAI)({
            system: `${SYSTEM_PROMPT}\n\n${nameHint}`,
            messages: turns,
            maxTokens: 2500,
            effort: 'low',
            timeoutMs: 25_000,
            maxRetries: 1,
        });
        return { ok: true, text };
    }),
    generateRelease: trpc_1.publicProcedure.input(conversationInput).mutation(async ({ ctx, input }) => {
        if (ctx.authFailed) {
            throw new server_1.TRPCError({
                code: 'UNAUTHORIZED',
                message: 'Não consegui confirmar seu login. Recarregue a página ou entre de novo.',
            });
        }
        const turns = toTurns(input.messages);
        const profile = ctx.user ? await (0, profile_1.ensureProfile)(ctx.user) : null;
        // As duas travas vêm antes da IA: a chamada é paga mesmo quando a pauta é recusada.
        if (profile) {
            if ((await (0, profile_1.ensureCredits)(profile.id)) <= 0) {
                throw new server_1.TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Você não tem créditos suficientes para gerar uma nova pauta.',
                });
            }
        }
        else {
            await (0, rateLimit_1.enforceLimit)(`release:visitante:${(0, rateLimit_1.visitorKey)(ctx.ip)}`, GUEST_RELEASES_PER_DAY, rateLimit_1.DAY, 'Limite de demonstração atingido. Crie uma conta gratuita para gerar mais pautas!');
        }
        const today = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
        const { text, truncated } = await (0, ai_1.askAI)({
            messages: [...turns, { role: 'user', content: releasePrompt(today) }],
            maxTokens: 8000,
            effort: 'medium',
            // Sem nova tentativa automática: duas não caberiam no tempo da função (60 s na Vercel e na Netlify).
            timeoutMs: 45_000,
            maxRetries: 0,
        });
        if (truncated) {
            throw new server_1.TRPCError({
                code: 'INTERNAL_SERVER_ERROR',
                message: 'O release ficou incompleto. Nenhum crédito foi usado; tente gerar de novo.',
            });
        }
        const story = splitRelease(text);
        if (profile)
            await saveClientStory(profile.id, story, input.messages);
        else
            await saveGuestStory(story, input.messages);
        // A pauta já está pronta: se o e-mail falhar, fica no log e no painel de curadoria.
        await (0, notify_1.notifyCuradoria)({
            clientName: profile?.name ?? 'Visitante (demonstração)',
            title: story.title,
            content: story.content,
        });
        return { ok: true, text: story.content, title: story.title };
    }),
});
