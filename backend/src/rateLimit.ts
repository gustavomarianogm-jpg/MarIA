import { createHash } from 'crypto';
import type { Request } from 'express';
import { TRPCError } from '@trpc/server';
import { supabase } from './supabase';

// Reserva para quando o banco não responde ou a migração ainda não foi aplicada.
// Vale só dentro de uma mesma instância da função, então protege menos.
const memory = new Map<string, { hits: number; resetAt: number }>();

function consumeInMemory(key: string, max: number, windowSeconds: number) {
  const now = Date.now();
  if (memory.size > 5000) {
    for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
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
export function visitorKey(req: Request) {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'desconhecido';
  return createHash('sha256')
    .update(`${process.env.SUPABASE_SERVICE_KEY || 'maria'}:${ip}`)
    .digest('hex')
    .slice(0, 32);
}

export async function enforceLimit(
  key: string,
  max: number,
  windowSeconds: number,
  message: string
) {
  const { data, error } = await supabase.rpc('consume_rate_limit', {
    p_key: key,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  const allowed =
    !error && typeof data === 'boolean' ? data : consumeInMemory(key, max, windowSeconds);

  if (!allowed) throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message });
}

export const HOUR = 60 * 60;
export const DAY = 24 * HOUR;
