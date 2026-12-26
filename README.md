# MarIA — Assessora de Imprensa Virtual

> A 1ª Assessora de Imprensa Virtual do Brasil 🇧🇷

A MarIA usa inteligência artificial para ajudar PMEs, startups e empreendedores a transformar suas histórias em pautas jornalísticas profissionais — sem precisar de uma assessoria tradicional.

## ✨ Funcionalidades

- **Chat com IA** — A MarIA entrevista o usuário como uma jornalista experiente
- **Geração de Release** — Release profissional gerado automaticamente via Claude (Anthropic)
- **Waitlist** — Sistema de inscrição com persistência no Supabase
- **Dashboard** — Painel de controle para gerenciar pautas e créditos
- **Curadoria Admin** — Painel interno para revisão humana de pautas
- **Feed de Jornalistas** — Matchmaking entre pautas e jornalistas

## 🏗️ Arquitetura

O projeto adota uma arquitetura de monorepo estruturada para rodar localmente com servidores Node dedicados e em produção como função na Netlify ou na Vercel.

```text
MarIA/
├── frontend/               # Site e telas (React + Vite + TypeScript)
│   ├── api/index.ts        # Entrada da API na Vercel (usa o código de backend/)
│   └── vercel.json         # Rotas, tempo limite e cabeçalhos de segurança
├── netlify.toml            # O mesmo, para a Netlify
├── backend/                # API (Express + tRPC + TypeScript)
│   ├── netlify/functions/  # Entrada da API na Netlify
│   └── test/               # Testes, com banco, IA e e-mail simulados
└── supabase/migrations/    # Estrutura do banco, em ordem de execução
```

**Stack:**
- **Frontend:** React 19, Vite, Tailwind CSS 4, TypeScript
- **Backend:** Node.js 22.x, Express, tRPC, TypeScript
- **IA:** Anthropic Claude (modelo definido em `backend/src/ai.ts`; troque pela variável `ANTHROPIC_MODEL`)
- **Banco de Dados:** Supabase (PostgreSQL)
- **Deploy:** Netlify ou Vercel

## 🚀 Setup Local

### Pré-requisitos

- [Node.js](https://nodejs.org/) 22
- Conta no [Supabase](https://supabase.com/)
- API Key da [Anthropic](https://console.anthropic.com/)

### Instalação

1. Clone o repositório:
   ```bash
   git clone https://github.com/gustavomarianogm-jpg/MarIA.git
   cd MarIA
   ```

2. Crie o arquivo `.env` na raiz (usado pela API):
   ```env
   SUPABASE_URL=https://seu-projeto.supabase.co
   SUPABASE_SERVICE_KEY=sua-service-role-key
   ANTHROPIC_API_KEY=sua-api-key
   ```
   e o arquivo `frontend/.env.local` (usado pelo site):
   ```env
   VITE_SUPABASE_URL=https://seu-projeto.supabase.co
   VITE_SUPABASE_ANON_KEY=sua-chave-publica-anon
   ```

3. Instale todas as dependências do monorepo de uma só vez:
   ```bash
   npm run install:all
   ```

4. Crie as tabelas no Supabase:
   - Acesse o [SQL Editor](https://supabase.com/dashboard/project/_/sql) do seu projeto
   - Execute os arquivos de `supabase/migrations/`, um por vez, na ordem dos nomes

5. Inicie os servidores de desenvolvimento (Frontend + Backend simultaneamente):
   ```bash
   npm run dev
   ```

6. Acesse [http://localhost:5173](http://localhost:5173) (ou a porta padrão que o Vite subir). O backend estará escutando em [http://localhost:4000/trpc](http://localhost:4000/trpc).

## ✅ Testes

```bash
cd backend && npm test              # API, com banco, IA e e-mail simulados
cd frontend && npm run typecheck    # tipos
cd frontend && npm run lint
```

## 📦 Deploy

O projeto roda na Netlify e na Vercel. Cada mudança que entra na branch `main` é publicada automaticamente. Depois de criar ou alterar uma variável de ambiente, faça um novo deploy: ela só vale a partir dele.

- **Netlify:** passo a passo em [docs/NETLIFY.md](docs/NETLIFY.md).
- **Vercel:** projeto `mar-ia-mhjz`, com `frontend` como pasta raiz.

Ao mudar rotas ou cabeçalhos de segurança, altere `netlify.toml` e `frontend/vercel.json` juntos.

Para conferir se está tudo configurado, abra `/trpc/healthcheck` no endereço do site. A resposta diz o que falta, sem mostrar nenhuma chave.

## 🔐 Variáveis de Ambiente

| Variável | Para que serve | Obrigatória |
|---|---|---|
| `SUPABASE_URL` | Endereço do projeto Supabase | ✅ |
| `SUPABASE_SERVICE_KEY` | Chave `service_role` do Supabase (**secreta**) | ✅ |
| `ANTHROPIC_API_KEY` | Chave da Anthropic, usada pelo chat (**secreta**) | ✅ |
| `VITE_SUPABASE_URL` | O mesmo endereço do Supabase, para o login no site | ✅ |
| `VITE_SUPABASE_ANON_KEY` | Chave pública (`anon`) do Supabase, para o login no site | ✅ |
| `RESEND_API_KEY` | Chave do Resend; sem ela nenhum e-mail sai (**secreta**) | ✅ em produção |
| `RESEND_FROM` | Remetente dos e-mails, em domínio verificado no Resend | ✅ em produção |
| `MARIA_PRESS_EMAIL` | E-mail da curadoria, que recebe as pautas novas | recomendada |
| `FRONTEND_URL` | Endereço do site usado nos links dos e-mails | na Vercel, se o domínio mudar; a Netlify informa sozinha |
| `ALLOWED_ORIGIN` | Outro endereço autorizado a usar a API | ❌ |
| `ANTHROPIC_MODEL` | Troca o modelo de IA sem mexer no código | ❌ |
| `GUEST_RELEASES_PER_DAY` | Releases grátis por dia, por conexão, sem login (padrão: 5) | ❌ |
| `VITE_API_URL` | Endereço da API, se ela não estiver junto do site | ❌ |

> ⚠️ **Nunca faça commit do arquivo `.env`** e nunca coloque uma chave secreta em variável que começa com `VITE_`: essas ficam visíveis para qualquer visitante.

## 🗃️ Banco de Dados

A estrutura está em `supabase/migrations/`: `users`, `stories`, `credits`, `matches`, `waitlist` e `rate_limits`, entre outras. Só a API acessa o banco, com a chave `service_role`. A migração `20261226000000_protege_banco.sql` completa a estrutura e fecha o acesso direto pela chave pública.

O banco de produção (`maria-production`) foi criado à parte, com outra estrutura. Nele, execute **somente** `20261226000000_protege_banco.sql`.

> ⚠️ Configure `SUPABASE_SERVICE_KEY` na hospedagem **antes** de executar essa migração. Sem ela, a API também perde o acesso.

### Ligar o administrador

O painel `/admin` só abre para a conta marcada como `admin` no banco.

1. Entre no site uma vez com o e-mail do administrador (o que está em `20260101000001_migration_tags_admin.sql`). Vai aparecer um aviso de que a conta ainda não foi ligada: é esperado.
2. No SQL Editor do Supabase, execute `20261226000000_protege_banco.sql`. Pode executar de novo, se já tiver rodado antes.
3. Recarregue o site. O botão **Admin** aparece no menu.

## 📄 Licença

Este projeto está licenciado sob a [MIT License](LICENSE).

---

Feito com ❤️ em Goiás 🇧🇷
