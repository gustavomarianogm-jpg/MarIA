export const MARIA_PRESS_EMAIL =
  process.env.MARIA_PRESS_EMAIL || 'mariapress.comunica@gmail.com';
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';

/**
 * O remetente de teste do Resend (onboarding@resend.dev) só entrega para o dono
 * da conta. Para chegar a clientes e jornalistas é preciso verificar o domínio
 * (docs/dns-setup.md) e definir RESEND_FROM.
 */
const RESEND_FROM = process.env.RESEND_FROM || 'MarIA <onboarding@resend.dev>';

export const siteUrl = () =>
  (process.env.FRONTEND_URL || 'https://mar-ia-mhjz.vercel.app').replace(/\/+$/, '');

export const storyUrl = (storyId: string) => `${siteUrl()}/pauta/${storyId}`;

interface Email {
  to: string;
  subject: string;
  html: string;
}

export type EmailResult = { ok: boolean; simulated?: boolean };

/** Todo texto vindo de pessoas ou da IA passa por aqui antes de entrar no HTML. */
const esc = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const layout = (color: string, heading: string, body: string) => `
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
    <h2 style="color: ${color};">${heading}</h2>
    ${body}
    <p>Abraços,<br/>Equipe MarIA</p>
  </div>
`;

const quoted = (text: string) => `
  <div style="background: #FAFAF9; padding: 16px; border-radius: 8px; border: 1px solid #EEE; white-space: pre-wrap;">${esc(text)}</div>
`;

const button = (href: string, label: string) => `
  <p><a href="${esc(href)}" style="display: inline-block; background: #9D4EDD; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold;">${label}</a></p>
`;

/** Nunca lança erro: falha de e-mail não pode derrubar a ação que já foi concluída. */
async function send(emails: Email[]): Promise<EmailResult> {
  if (emails.length === 0) return { ok: true };

  if (!RESEND_API_KEY) {
    console.warn(
      `[NOTIFY] RESEND_API_KEY não configurada. ${emails.length} e-mail(s) não enviado(s).`
    );
    return { ok: false, simulated: true };
  }

  const payload = emails.map(({ to, subject, html }) => ({
    from: RESEND_FROM,
    to: [to],
    subject: subject.replace(/\s+/g, ' ').trim(),
    html,
  }));

  try {
    let ok = true;
    // O envio em lote do Resend aceita até 100 e-mails por requisição.
    for (let i = 0; i < payload.length; i += 100) {
      const res = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload.slice(i, i + 100)),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        console.error(`[NOTIFY] Resend respondeu ${res.status}:`, await res.text());
        ok = false;
      }
    }
    return { ok };
  } catch (err) {
    console.error('[NOTIFY] Erro ao enviar e-mail:', err);
    return { ok: false };
  }
}

export function notifyCuradoria(story: { clientName: string; title: string; content: string }) {
  return send([
    {
      to: MARIA_PRESS_EMAIL,
      subject: `[Curadoria] Nova pauta de ${story.clientName}`,
      html: layout(
        '#E91E8C',
        'Nova pauta para curadoria 🚀',
        `<p><strong>Cliente:</strong> ${esc(story.clientName)}</p>
         <p><strong>Título:</strong> ${esc(story.title)}</p>
         ${quoted(story.content)}
         ${button(`${siteUrl()}/admin`, 'Abrir painel de curadoria')}`
      ),
    },
  ]);
}

export function notifyClientApproval(to: string, name: string, title: string) {
  return send([
    {
      to,
      subject: `Boas notícias: sua pauta "${title}" foi aprovada!`,
      html: layout(
        '#E91E8C',
        'Sua pauta foi aprovada! 🎉',
        `<p>Olá, <strong>${esc(name)}</strong>!</p>
         <p>A sua pauta <strong>"${esc(title)}"</strong> foi revisada e aprovada pela nossa curadoria.</p>
         <p>Agora vamos procurar jornalistas que cobrem o seu tema. Avisamos por e-mail quando houver novidade.</p>`
      ),
    },
  ]);
}

export function notifyClientRejection(to: string, name: string, title: string, feedback: string) {
  return send([
    {
      to,
      subject: `Sua pauta "${title}" precisa de ajustes`,
      html: layout(
        '#FF6B35',
        'Sua pauta precisa de ajustes 📝',
        `<p>Olá, <strong>${esc(name)}</strong>.</p>
         <p>A sua pauta <strong>"${esc(title)}"</strong> precisa de alguns ajustes antes de seguir para os jornalistas.</p>
         <h3 style="color: #9D4EDD;">O que a curadoria pediu:</h3>
         ${quoted(feedback)}
         <p>Você pode criar uma nova pauta no painel já com esses ajustes.</p>`
      ),
    },
  ]);
}

export function notifyClientMatch(
  to: string,
  name: string,
  title: string,
  matches: { name: string; score: number; outlet?: string | null }[]
) {
  const items = matches
    .map(
      (m) =>
        `<li style="margin-bottom: 10px;"><strong>${esc(m.name)}</strong>${
          m.outlet ? ` (${esc(m.outlet)})` : ''
        } — compatibilidade: ${m.score}%</li>`
    )
    .join('');
  return send([
    {
      to,
      subject: `Encontramos jornalistas para "${title}"`,
      html: layout(
        '#E91E8C',
        'Temos um match! 🎯',
        `<p>Olá, <strong>${esc(name)}</strong>!</p>
         <p>Estes jornalistas cobrem o tema da sua pauta <strong>"${esc(title)}"</strong> e já foram avisados:</p>
         <ul>${items}</ul>
         <p>Quem se interessar recebe o seu contato, e você fica sabendo por e-mail.</p>`
      ),
    },
  ]);
}

export function notifyClientInterest(
  to: string,
  name: string,
  title: string,
  journalist: { name: string; outlet: string | null }
) {
  return send([
    {
      to,
      subject: `Um jornalista se interessou por "${title}"`,
      html: layout(
        '#E91E8C',
        'Um jornalista quer falar com você 🎤',
        `<p>Olá, <strong>${esc(name)}</strong>!</p>
         <p><strong>${esc(journalist.name)}</strong>${
           journalist.outlet ? ` (${esc(journalist.outlet)})` : ''
         } se interessou pela sua pauta <strong>"${esc(title)}"</strong> e recebeu o seu contato.</p>
         <p>Fique de olho no seu e-mail.</p>`
      ),
    },
  ]);
}

export function notifyJournalistsNewMatch(
  journalists: { name: string; email: string }[],
  title: string,
  storyId: string
) {
  return send(
    journalists.map((j) => ({
      to: j.email,
      subject: `Nova pauta: ${title}`,
      html: layout(
        '#9D4EDD',
        'Uma pauta para a sua editoria 📰',
        `<p>Olá, <strong>${esc(j.name)}</strong>,</p>
         <p>Esta pauta combina com as editorias que você acompanha:</p>
         <h3 style="color: #E91E8C;">"${esc(title)}"</h3>
         <p>Leia o release completo e, se quiser, peça o contato da fonte.</p>
         ${button(storyUrl(storyId), 'Ler a pauta')}`
      ),
    }))
  );
}

/** O contato da fonte vai só para o e-mail cadastrado, nunca para a tela. */
export function sendSourceContact(
  journalist: { name: string; email: string },
  title: string,
  source: { name: string; email: string }
) {
  return send([
    {
      to: journalist.email,
      subject: `Contato da fonte: ${title}`,
      html: layout(
        '#9D4EDD',
        'Contato da fonte 🎤',
        `<p>Olá, <strong>${esc(journalist.name)}</strong>,</p>
         <p>Você pediu o contato da pauta <strong>"${esc(title)}"</strong>:</p>
         <p><strong>Nome:</strong> ${esc(source.name)}<br/>
            <strong>E-mail:</strong> <a href="mailto:${esc(source.email)}">${esc(source.email)}</a></p>`
      ),
    },
  ]);
}
