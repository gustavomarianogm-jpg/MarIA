"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findProfile = findProfile;
exports.ensureProfile = ensureProfile;
exports.ensureCredits = ensureCredits;
const server_1 = require("@trpc/server");
const supabase_1 = require("./supabase");
const UNIQUE_VIOLATION = '23505';
const dbError = (context, detail) => {
    console.error(`[PROFILE] ${context}:`, detail);
    return new server_1.TRPCError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Não consegui acessar sua conta agora. Tente de novo em alguns minutos.',
    });
};
/**
 * Procura o perfil de quem está logado. A linha pode ter o mesmo id do login ou,
 * quando foi criada antes dele (jornalista pelo formulário, admin pela migração),
 * apontar para o login pela coluna openId.
 */
async function findProfile(authId) {
    const { data, error } = await supabase_1.supabase
        .from('users')
        .select('*')
        .or(`id.eq.${authId},openId.eq.${authId}`)
        .limit(1)
        .maybeSingle();
    if (error)
        throw dbError('Erro ao buscar perfil', error.message);
    return data;
}
async function ensureProfile(authUser) {
    const existing = await findProfile(authUser.id);
    if (existing)
        return existing;
    const email = (authUser.email ?? '').toLowerCase();
    const { data: sameEmail, error: emailError } = await supabase_1.supabase
        .from('users')
        .select('*')
        .eq('email', email)
        .maybeSingle();
    if (emailError)
        throw dbError('Erro ao buscar e-mail', emailError.message);
    if (sameEmail)
        return linkExistingProfile(sameEmail, authUser);
    const { data: created, error: createError } = await supabase_1.supabase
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
            if (winner)
                return winner;
        }
        throw dbError('Erro ao criar perfil', createError.message);
    }
    return created;
}
async function linkExistingProfile(profile, authUser) {
    if (profile.openId) {
        throw new server_1.TRPCError({
            code: 'CONFLICT',
            message: 'Este e-mail já está ligado a outro acesso. Fale com a equipe da MarIA.',
        });
    }
    // Admin não é ligado automaticamente: se a confirmação de e-mail estivesse
    // desligada no Supabase, qualquer pessoa poderia assumir o painel.
    if (profile.role === 'admin') {
        throw new server_1.TRPCError({
            code: 'FORBIDDEN',
            message: 'Seu acesso de administração ainda não foi ligado a este login. Veja "Ligar o administrador" no README.',
        });
    }
    if (!authUser.email_confirmed_at) {
        throw new server_1.TRPCError({
            code: 'FORBIDDEN',
            message: 'Confirme seu e-mail antes de acessar a conta.',
        });
    }
    const { data, error } = await supabase_1.supabase
        .from('users')
        .update({ openId: authUser.id })
        .eq('id', profile.id)
        .is('openId', null)
        .select()
        .single();
    if (error)
        throw dbError('Erro ao ligar perfil ao login', error.message);
    return data;
}
/** Saldo de créditos; cria a carteira inicial se ela ainda não existir. */
async function ensureCredits(profileId) {
    const read = () => supabase_1.supabase.from('credits').select('balance').eq('userId', profileId).maybeSingle();
    const { data, error } = await read();
    if (error)
        throw dbError('Erro ao ler créditos', error.message);
    if (data)
        return data.balance ?? 0;
    const { data: created, error: createError } = await supabase_1.supabase
        .from('credits')
        .insert({ userId: profileId })
        .select('balance')
        .single();
    if (!createError)
        return created.balance ?? 0;
    if (createError.code === UNIQUE_VIOLATION) {
        const { data: winner } = await read();
        if (winner)
            return winner.balance ?? 0;
    }
    throw dbError('Erro ao criar carteira de créditos', createError.message);
}
