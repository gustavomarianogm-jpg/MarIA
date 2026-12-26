/**
 * Texto de erro para mostrar à pessoa. Só as respostas da nossa API trazem uma
 * mensagem pronta (campo `data`); falha de rede ou de servidor vira aviso simples.
 */
export function errorMessage(err: unknown): string {
  const { data, message } = (err ?? {}) as { data?: unknown; message?: string };
  if (data && message) return message;
  return 'Não consegui falar com o servidor. Verifique sua internet e tente de novo.';
}
