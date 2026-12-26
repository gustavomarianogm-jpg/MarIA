export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isAudio?: boolean;
  audioUrl?: string;
  duration?: string;
  files?: { name: string; type: string; url: string }[];
  isFinalRelease?: boolean;
  /** Aviso de falha mostrado na tela; nunca é enviado para a IA. */
  isError?: boolean;
};

const CHAT_KEY = 'maria_chat_messages_v2';

export const newChat = (): ChatMessage[] => [
  {
    id: crypto.randomUUID(),
    role: 'assistant',
    content:
      'Oi! 👋 Sou a MarIA, jornalista. Tô aqui pra transformar a sua história em uma matéria que jornalista quer publicar. Antes de a gente começar: me conta seu nome e o que você faz?',
  },
];

export function loadChat(): ChatMessage[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(CHAT_KEY) ?? 'null');
    if (Array.isArray(saved) && saved.length > 0) {
      // Os endereços das prévias só valem até a página recarregar; sobra o nome do arquivo.
      return (saved as ChatMessage[]).map((m) =>
        m.files ? { ...m, files: m.files.map((f) => ({ ...f, url: '' })) } : m
      );
    }
  } catch {
    /* conversa salva ilegível: começa uma nova */
  }
  return newChat();
}

export const saveChat = (messages: ChatMessage[]) =>
  localStorage.setItem(CHAT_KEY, JSON.stringify(messages));

/** "Nova pauta": descarta a conversa concluída, mas retoma uma entrevista pela metade. */
export function clearFinishedChat() {
  if (loadChat().some((m) => m.isFinalRelease)) localStorage.removeItem(CHAT_KEY);
}
