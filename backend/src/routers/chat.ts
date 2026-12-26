import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, publicProcedure } from '../trpc';
import { supabase } from '../supabase';
import { askAI, type ChatTurn } from '../ai';
import { EDITORIAS, normalizeTag } from '../editorias';
import { notifyCuradoria } from '../notify';
import { ensureCredits, ensureProfile, findProfile } from '../profile';
import { enforceLimit, visitorKey, DAY, HOUR } from '../rateLimit';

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

const releasePrompt = (today: string) => `Com base na conversa, escreva um release jornalístico profissional em português do Brasil.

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

Depois do release, em uma última linha separada, escreva EDITORIAS: seguido de 1 a 3 editorias que combinem com o tema, separadas por vírgula e escolhidas SOMENTE desta lista: ${EDITORIAS.join(', ')}.`;

// O navegador já deixa o visitante gerar uma pauta só. Este limite, por conexão,
// é a trava contra abuso; é maior que 1 porque várias pessoas dividem o mesmo IP
// (celular, escritório, evento). Em um congresso, aumente na hospedagem.
const GUEST_RELEASES_PER_DAY = Number(process.env.GUEST_RELEASES_PER_DAY) || 5;

const MAX_CONVERSATION_CHARS = 60_000;

const conversationInput = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(12_000, 'Mensagem longa demais. Divida em partes menores.'),
      })
    )
    .min(1, 'Escreva uma mensagem para começar.')
    .max(120, 'A conversa ficou longa demais. Comece uma nova pauta.')
    .refine(
      (messages) =>
        messages.reduce((total, m) => total + m.content.length, 0) <= MAX_CONVERSATION_CHARS,
      'A conversa ficou longa demais. Comece uma nova pauta.'
    ),
});

/** Prepara o histórico para a IA: sem avisos de erro da tela e começando pelo usuário. */
function toTurns(messages: ChatTurn[]): ChatTurn[] {
  const turns = messages.filter(
    (m) => m.content.trim() && !(m.role === 'assistant' && m.content.startsWith('⚠️'))
  );
  if (!turns.some((m) => m.role === 'user')) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Conte um pouco da sua história antes de continuar.',
    });
  }
  // A tela abre com a saudação da MarIA, mas a API espera que o usuário fale primeiro.
  return turns[0].role === 'assistant' ? [{ role: 'user', content: 'Olá!' }, ...turns] : turns;
}

/** Separa o release da linha "EDITORIAS: ..." e descarta o que não for da lista. */
export function splitRelease(raw: string) {
  const line = raw.match(/\n\s*\**EDITORIAS\s*:\**([^\n]*)\s*$/i);
  const content = (line ? raw.slice(0, line.index) : raw).trim();
  const suggested = (line?.[1] ?? '').split(',').map(normalizeTag);
  const tags = EDITORIAS.filter((e) => suggested.includes(normalizeTag(e)))
    .slice(0, 3)
    .map((e) => e.toLowerCase());
  const heading = content.match(/^#\s+(.+)$/m)?.[1].replace(/\*/g, '').trim();
  return { content, tags, title: heading || 'Nova pauta' };
}

async function saveConversation(userId: string | null, title: string, messages: ChatTurn[]) {
  const { data: conversation, error } = await supabase
    .from('conversations')
    .insert({ userId, title, status: 'completed' })
    .select('id')
    .single();
  if (error) {
    console.error('[CHAT] Erro ao salvar conversa:', error.message);
    return null;
  }

  const { error: messagesError } = await supabase
    .from('messages')
    .insert(messages.map((m) => ({ conversationId: conversation.id, ...m })));
  if (messagesError) console.error('[CHAT] Erro ao salvar mensagens:', messagesError.message);
  return conversation.id as string;
}

async function saveGuestStory(story: ReturnType<typeof splitRelease>, messages: ChatTurn[]) {
  const conversationId = await saveConversation(null, story.title, messages);
  const { error } = await supabase
    .from('stories')
    .insert({ userId: null, conversationId, ...story, status: 'review' });
  if (error) console.error('[CHAT] Erro ao salvar pauta de visitante:', error.message);
}

/** Debita o crédito e cria a pauta na mesma transação do banco. */
async function saveClientStory(
  profileId: string,
  story: ReturnType<typeof splitRelease>,
  messages: ChatTurn[]
) {
  const conversationId = await saveConversation(profileId, story.title, messages);
  const { data: storyId, error } = await supabase.rpc('create_story_with_credit', {
    p_user_id: profileId,
    p_conversation_id: conversationId,
    p_title: story.title,
    p_content: story.content,
  });
  if (error || !storyId) {
    console.error('[CHAT] Erro ao salvar pauta:', error?.message);
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Não consegui salvar sua pauta. Nenhum crédito foi usado; tente de novo.',
    });
  }

  const { error: tagsError } = await supabase
    .from('stories')
    .update({ tags: story.tags })
    .eq('id', storyId);
  if (tagsError) console.error('[CHAT] Erro ao salvar editorias:', tagsError.message);
}

export const chatRouter = router({
  sendMessage: publicProcedure.input(conversationInput).mutation(async ({ ctx, input }) => {
    const turns = toTurns(input.messages);

    await enforceLimit(
      ctx.user ? `chat:conta:${ctx.user.id}` : `chat:visitante:${visitorKey(ctx.ip)}`,
      200,
      HOUR,
      'Você enviou muitas mensagens em pouco tempo. Tente de novo mais tarde.'
    );

    // Sem o nome a entrevista segue normalmente: banco fora do ar não derruba o chat.
    const profile = ctx.user ? await findProfile(ctx.user.id).catch(() => null) : null;
    const firstName = profile?.name.split(' ')[0];
    const nameHint =
      firstName && firstName !== 'Empreendedor'
        ? `O nome do entrevistado é: ${firstName}.`
        : 'Você ainda não sabe o nome do entrevistado: use o que ele informar na conversa.';

    const { text } = await askAI({
      system: `${SYSTEM_PROMPT}\n\n${nameHint}`,
      messages: turns,
      maxTokens: 2500,
      effort: 'low',
      timeoutMs: 25_000,
      maxRetries: 1,
    });
    return { ok: true, text };
  }),

  generateRelease: publicProcedure.input(conversationInput).mutation(async ({ ctx, input }) => {
    if (ctx.authFailed) {
      throw new TRPCError({
        code: 'UNAUTHORIZED',
        message: 'Não consegui confirmar seu login. Recarregue a página ou entre de novo.',
      });
    }

    const turns = toTurns(input.messages);
    const profile = ctx.user ? await ensureProfile(ctx.user) : null;

    // As duas travas vêm antes da IA: a chamada é paga mesmo quando a pauta é recusada.
    if (profile) {
      if ((await ensureCredits(profile.id)) <= 0) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Você não tem créditos suficientes para gerar uma nova pauta.',
        });
      }
    } else {
      await enforceLimit(
        `release:visitante:${visitorKey(ctx.ip)}`,
        GUEST_RELEASES_PER_DAY,
        DAY,
        'Limite de demonstração atingido. Crie uma conta gratuita para gerar mais pautas!'
      );
    }

    const today = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const { text, truncated } = await askAI({
      messages: [...turns, { role: 'user', content: releasePrompt(today) }],
      maxTokens: 8000,
      effort: 'medium',
      // Sem nova tentativa automática: duas não caberiam no tempo da função (60 s na Vercel e na Netlify).
      timeoutMs: 45_000,
      maxRetries: 0,
    });
    if (truncated) {
      throw new TRPCError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'O release ficou incompleto. Nenhum crédito foi usado; tente gerar de novo.',
      });
    }

    const story = splitRelease(text);
    if (profile) await saveClientStory(profile.id, story, input.messages);
    else await saveGuestStory(story, input.messages);

    // A pauta já está pronta: se o e-mail falhar, fica no log e no painel de curadoria.
    await notifyCuradoria({
      clientName: profile?.name ?? 'Visitante (demonstração)',
      title: story.title,
      content: story.content,
    });

    return { ok: true, text: story.content, title: story.title };
  }),
});
