import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/utils/supabase';

export function AuthPage({ message }: { message?: string }) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [errorText, setErrorText] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorText('');
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      setSentTo(email);
    } catch (err: unknown) {
      console.error('Erro no login:', err);
      setErrorText('Não consegui enviar o link agora. Confira o e-mail e tente de novo em alguns minutos.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-paper text-ink p-4 justify-center">
      <div className="w-full max-w-[440px] pt-[8vh]">
        
        {/* Logo */}
        <div className="flex items-center gap-2 mb-10 justify-center">
          <div className="w-10 h-10 bg-ink text-paper rounded-full flex items-center justify-center font-bold text-xl">
            &#8734;
          </div>
          <div className="font-display font-bold text-2xl tracking-tight">
            Mar<em className="text-rose not-italic">IA</em>
          </div>
        </div>
        
        {/* Card */}
        <div className="bg-white rounded-[24px] p-8 shadow-sm border border-border/40">
          <h3 className="text-xl font-bold mb-2">Entrar ou criar conta</h3>
          <div className="text-slate-500 text-sm mb-6">{message || 'Informe seu e-mail e enviamos um link de acesso, sem senha. Se for seu primeiro acesso, a conta é criada na hora.'}</div>
          
          <form onSubmit={handleLogin}>
            <div className="mb-5">
              <label htmlFor="email" className="block text-sm font-medium mb-2">Seu e-mail</label>
              <input 
                id="email"
                type="email" 
                placeholder="seu@email.com.br" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-rose focus:ring-1 focus:ring-rose transition-all text-sm"
              />
            </div>
            <button type="submit" className="w-full bg-gradient-to-r from-rose to-plum text-white font-bold py-3 px-4 rounded-xl hover:opacity-90 transition-opacity text-sm" disabled={loading}>
              {loading ? 'Enviando...' : 'Receber link de acesso'}
            </button>
          </form>

          {sentTo && (
            <p role="status" className="mt-6 p-4 rounded-xl bg-emerald-50 text-emerald-800 text-sm">
              Link enviado para <strong>{sentTo}</strong>. Abra seu e-mail e toque no link para entrar. Se não aparecer, olhe a caixa de spam.
            </p>
          )}
          {errorText && (
            <p role="alert" className="mt-6 p-4 rounded-xl bg-red-50 text-red-800 text-sm">{errorText}</p>
          )}

          <div className="text-center mt-6 text-sm text-slate-500">
            Jornalista? <Link to="/journalist-signup" className="text-rose font-medium hover:underline">Cadastre-se para receber pautas</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
