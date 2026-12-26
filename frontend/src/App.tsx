import { useState, useEffect, useMemo } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, useLocation, useParams } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { httpBatchLink } from '@trpc/client';
import { trpc } from './utils/trpc';
import { supabase } from './utils/supabase';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { ChatPage } from './pages/ChatPage';
import { AdminPage } from './pages/AdminPage';
import { LandingPage } from './pages/LandingPage';
import { JournalistSignupPage } from './pages/JournalistSignupPage';
import { StoryPublicPage } from './pages/StoryPublicPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { errorMessage } from './lib/errors';
import {
  TermsPage,
  PrivacyPage,
  HelpPage,
  ContactPage,
} from './pages/StaticPages';

// O link do e-mail volta para a página inicial com o acesso na URL. Guardamos isso
// antes de o Supabase limpar o endereço, para levar a pessoa direto ao painel.
const cameFromEmailLink = /[#&?](access_token|code)=/.test(
  window.location.hash + window.location.search
);

/** Endereço enviado aos jornalistas por e-mail: /pauta/<id>. */
function StoryRoute() {
  const { storyId } = useParams();
  return <StoryPublicPage storyId={storyId ?? ''} />;
}

function AdminNavButton({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { data: profile } = trpc.user.me.useQuery();
  if (profile?.role !== 'admin') return null;
  return (
    <button
      className={`nav-btn ${active ? 'active' : ''}`}
      onClick={onClick}
      style={{ color: '#854F0B', background: 'rgba(239,159,39,0.08)' }}
    >
      ⚙ Admin
    </button>
  );
}

/** A trava de verdade está na API; aqui só evitamos mostrar um painel vazio. */
function AdminRoute() {
  const { data: profile, error, isPending } = trpc.user.me.useQuery();
  if (isPending) return null;
  if (profile?.role === 'admin') return <AdminPage />;
  return (
    <main className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-2xl font-bold">Acesso restrito</h1>
      <p className="text-slate-600">
        {error ? errorMessage(error) : 'Esta área é exclusiva para administradores.'}
      </p>
    </main>
  );
}

function AppContent() {
  const [session, setSession] = useState<Session | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  const isLoggedIn = !!session;
  useEffect(() => {
    if (isLoggedIn && cameFromEmailLink && window.location.pathname === '/') {
      navigate('/dash', { replace: true });
    }
    // Só na chegada pelo link: depois a pessoa pode voltar ao início à vontade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn]);

  const [queryClient] = useState(() => new QueryClient());
  
  const trpcClient = useMemo(() => {
    // Em produção a API responde no mesmo endereço do site (vercel.json ou netlify.toml).
    let trpcUrl =
      import.meta.env.VITE_API_URL ||
      (import.meta.env.PROD ? '/trpc' : 'http://localhost:4000/trpc');
    if (!trpcUrl.endsWith('/trpc')) {
      trpcUrl = trpcUrl.replace(/\/+$/, '') + '/trpc';
    }

    return trpc.createClient({
      links: [
        httpBatchLink({
          url: trpcUrl,
          headers() {
            return session ? { Authorization: `Bearer ${session.access_token}` } : {};
          },
        }),
      ],
    });
  }, [session]);

  const publicStoryId = new URLSearchParams(location.search).get('storyId');
  const isCongressMode = new URLSearchParams(location.search).get('congresso') === 'true';

  const isKnownNavRoute = ['/dash', '/admin'].includes(location.pathname);
  const showNav = isKnownNavRoute && !isCongressMode;

  const navigateTo = (route: string) => {
    navigate(route === 'landing' ? '/' : `/${route}`);
  };

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <div className={`min-h-screen flex flex-col font-sans ${showNav ? 'has-nav' : ''} ${['/', '/chat'].includes(location.pathname) ? 'bg-paper' : 'bg-slate-50'}`}>
          
          {showNav && (
            <nav
              id="nav"
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                zIndex: 1000,
                background: 'white',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                padding: '0 24px',
                height: '64px',
              }}
            >
              <div
                className="nav-logo"
                onClick={() => navigate('/')}
                style={{ cursor: 'pointer' }}
              >
                <div
                  className="nav-icon"
                >
                  &#8734;
                </div>
                <div
                  className="nav-brand"
                >
                  Mar
                  <em>IA</em>
                </div>
              </div>
              <div
                className="nav-links"
                style={{ display: 'flex', gap: '4px', marginLeft: 'auto' }}
              >
                <button
                  className={`nav-btn ${location.pathname === '/' ? 'active' : ''}`}
                  onClick={() => navigate('/')}
                >
                  Início
                </button>
                {session ? (
                  <>
                    <button
                      className={`nav-btn ${location.pathname === '/dash' ? 'active' : ''}`}
                      onClick={() => navigate('/dash')}
                    >
                      Dashboard
                    </button>
                    <button
                      className={`nav-btn ${location.pathname === '/chat' ? 'active' : ''}`}
                      onClick={() => navigate('/chat')}
                    >
                      Chat MarIA
                    </button>
                    <AdminNavButton
                      active={location.pathname === '/admin'}
                      onClick={() => navigate('/admin')}
                    />
                  </>
                ) : (
                  <button
                    className={`nav-btn ${['/dash', '/chat'].includes(location.pathname) ? 'active' : ''}`}
                    onClick={() => navigate('/dash')}
                  >
                    Testar grátis
                  </button>
                )}
              </div>
              {session && (
                <div
                  id="nav-user"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13px',
                    color: 'rgba(15,10,26,0.6)',
                    marginLeft: '8px',
                  }}
                >
                  <div
                    className="nav-av"
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {session.user.email?.[0].toUpperCase() || 'U'}
                  </div>
                  <div
                    id="nav-cred"
                    onClick={() => navigate('/dash')}
                    style={{ cursor: 'pointer' }}
                  >
                    Conta
                  </div>
                </div>
              )}
            </nav>
          )}

          <Routes>
            <Route path="/" element={<LandingPage onNavigate={navigateTo} />} />
            <Route path="/dash" element={session ? <DashboardPage /> : <AuthPage />} />
            <Route path="/chat" element={<ChatPage session={session} onNavigate={navigateTo} />} />
            <Route path="/admin" element={session ? <AdminRoute /> : <AuthPage />} />
            <Route path="/journalist-signup" element={<JournalistSignupPage onBack={() => navigate('/')} />} />
            <Route path="/pauta/:storyId" element={<StoryRoute />} />
            <Route path="/story" element={<StoryPublicPage storyId={publicStoryId || ''} />} />
            <Route path="/terms" element={<TermsPage onNavigate={navigateTo} />} />
            <Route path="/privacy" element={<PrivacyPage onNavigate={navigateTo} />} />
            <Route path="/help" element={<HelpPage onNavigate={navigateTo} />} />
            <Route path="/contact" element={<ContactPage onNavigate={navigateTo} />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </div>
      </QueryClientProvider>
    </trpc.Provider>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}

export default App;
