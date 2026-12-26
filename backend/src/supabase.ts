import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

// Carrega as variáveis do .env na raiz (acima do backend)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || 'https://dummy.supabase.co';
const supabaseKey =
  process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || 'dummy';

/** Diz se o backend está com a chave de serviço, sem nunca expor o valor. */
export function serviceKeyStatus(): 'ok' | 'ausente' | 'chave errada' {
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!key) return 'ausente';
  if (key.startsWith('sb_secret_')) return 'ok';
  try {
    const payload = JSON.parse(
      Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8')
    );
    return payload.role === 'service_role' ? 'ok' : 'chave errada';
  } catch {
    return 'chave errada';
  }
}

if (serviceKeyStatus() !== 'ok') {
  console.error(
    `[SUPABASE] SUPABASE_SERVICE_KEY: ${serviceKeyStatus()}. Com o banco protegido (RLS), ` +
      'o backend não consegue ler nem gravar sem a chave service_role.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    // Com o banco pausado, sem isto a requisição ficaria presa até a hospedagem derrubar a função.
    fetch: (input, init) =>
      fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(8000) }),
  },
});
