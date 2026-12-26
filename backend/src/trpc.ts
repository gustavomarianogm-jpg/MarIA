import { initTRPC, TRPCError } from '@trpc/server';
import * as trpcExpress from '@trpc/server/adapters/express';
import type { User } from '@supabase/supabase-js';
import { ZodError } from 'zod';
import { supabase } from './supabase';
import { ensureProfile, findProfile } from './profile';

interface Visitor {
  authorization?: string | null;
  ip: string;
}

/** Quem está chamando. Não depende da hospedagem: serve à Vercel e à Netlify. */
export async function buildContext({ authorization, ip }: Visitor) {
  let user: User | null = null;
  // Enviou credencial, mas não deu para confirmar (vencida ou banco fora do ar).
  let authFailed = false;

  if (authorization?.startsWith('Bearer ')) {
    const { data, error } = await supabase.auth.getUser(authorization.substring(7));
    if (data.user && !error) user = data.user;
    else authFailed = true;
  }

  return { ip, user, authFailed };
}

export const createContext = ({ req }: trpcExpress.CreateExpressContextOptions) => {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'desconhecido';
  return buildContext({ authorization: req.headers.authorization, ip });
};

type Context = Awaited<ReturnType<typeof buildContext>>;

const t = initTRPC.context<Context>().create({
  errorFormatter({ shape, error }) {
    // Mostra "E-mail inválido" em vez do JSON técnico da validação.
    if (error.cause instanceof ZodError) {
      return { ...shape, message: error.cause.issues[0]?.message ?? 'Dados inválidos.' };
    }
    return shape;
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Entre na sua conta para continuar.' });
  }
  return next({ ctx: { user: ctx.user } });
});

/** Usuário logado, já com a linha dele na tabela users. */
export const profileProcedure = protectedProcedure.use(async ({ ctx, next }) =>
  next({ ctx: { profile: await ensureProfile(ctx.user) } })
);

export const adminProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const profile = await findProfile(ctx.user.id);
  if (profile?.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Acesso restrito a administradores.' });
  }
  return next({ ctx: { profile } });
});
