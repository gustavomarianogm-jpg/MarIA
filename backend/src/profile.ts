import type { User } from '@supabase/supabase-js';
import { TRPCError } from '@trpc/server';
import { supabase } from './supabase';

export interface Profile {
  id: string;
  openId: string | null;
  name: string;
  email: string;
  role: 'user' | 'admin' | 'journalist';
  outlet: string | null;
  city: string | null;
  state: string | null;
  tags: string[] | null;
}

const UNIQUE_VIOLATION = '23505';

const dbError = (context: string, detail?: string) => {
  console.error(`[PROFILE] ${context}:`, detail);
  return new TRPCError({
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Não consegui acessar sua conta agora. Tente de novo em alguns minutos.',
  });
};

/**
 * Procura o perfil de quem está logado. A linha pode ter o mesmo id do login ou,
 * quando foi criada antes dele (jornalista pelo formulário, admin pela migração),
 * apontar para o login pela coluna openId.
 */
export async function findProfile(authId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .or(`id.eq.${authId},openId.eq.${authId}`)
    .limit(1)
    .maybeSingle();
  if (error) throw dbError('Erro ao buscar perfil', error.message);
  return data as Profile | null;
}

export async function ensureProfile(authUser: User): Promise<Profile> {
  const existing = await findProfile(authUser.id);
  if (existing) return existing;

  const email = (authUser.email ?? '').toLowerCase();
  const { data: sameEmail, error: emailError } = await supabase
    .from('users')
    .select('*')
    .eq('email', email)
    .maybeSingle();
  if (emailError) throw dbError('Erro ao buscar e-mail', emailError.message);

  if (sameEmail) return linkExistingProfile(sameEmail as Profile, authUser);

  const { data: created, error: createError } = await supabase
    .from('users')
    .insert({
      id: authUser.id,
      openId: authUser.id,
      email,
      name: authUser.user_metadata?.name || authUser.user_metadata?.full_name || 'Empreendedor',
      role: 'user',
    })
    .select()
    .single();

  if (createError) {
    // Duas requisições simultâneas no primeiro acesso: a outra já criou o perfil.
    if (createError.code === UNIQUE_VIOLATION) {
      const winner = await findProfile(authUser.id);
      if (winner) return winner;
    }
    throw dbError('Erro ao criar perfil', createError.message);
  }
  return created as Profile;
}

async function linkExistingProfile(profile: Profile, authUser: User): Promise<Profile> {
  if (profile.openId) {
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'Este e-mail já está ligado a outro acesso. Fale com a equipe da MarIA.',
    });
  }
  // Admin não é ligado automaticamente: se a confirmação de e-mail estivesse
  // desligada no Supabase, qualquer pessoa poderia assumir o painel.
  if (profile.role === 'admin') {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message:
        'Seu acesso de administração ainda não foi ligado a este login. Veja "Ligar o administrador" no README.',
    });
  }
  if (!authUser.email_confirmed_at) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Confirme seu e-mail antes de acessar a conta.',
    });
  }

  const { data, error } = await supabase
    .from('users')
    .update({ openId: authUser.id })
    .eq('id', profile.id)
    .is('openId', null)
    .select()
    .single();
  if (error) throw dbError('Erro ao ligar perfil ao login', error.message);
  return data as Profile;
}

/** Saldo de créditos; cria a carteira inicial se ela ainda não existir. */
export async function ensureCredits(profileId: string): Promise<number> {
  const read = () =>
    supabase.from('credits').select('balance').eq('userId', profileId).maybeSingle();

  const { data, error } = await read();
  if (error) throw dbError('Erro ao ler créditos', error.message);
  if (data) return data.balance ?? 0;

  const { data: created, error: createError } = await supabase
    .from('credits')
    .insert({ userId: profileId })
    .select('balance')
    .single();
  if (!createError) return created.balance ?? 0;

  if (createError.code === UNIQUE_VIOLATION) {
    const { data: winner } = await read();
    if (winner) return winner.balance ?? 0;
  }
  throw dbError('Erro ao criar carteira de créditos', createError.message);
}
