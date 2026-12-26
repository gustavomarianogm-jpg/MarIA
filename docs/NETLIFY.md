# Publicar a MarIA na Netlify

Guia para quem não programa. Faça na ordem; cada parte termina com um jeito de conferir.

> **Nunca mande o valor de uma chave por conversa, e-mail ou print.** Copie da página de origem e cole direto na Netlify.

## 1. Criar o site

1. Abra [app.netlify.com](https://app.netlify.com) e entre com a conta do GitHub.
2. Clique em **Add new project → Import an existing project → GitHub** e autorize o acesso ao repositório **MarIA**.
3. Escolha o repositório **MarIA** e a branch **main**.
4. Não mude os campos de build: o arquivo `netlify.toml` do projeto já preenche tudo.
5. **Antes de publicar**, cadastre as variáveis da parte 2, em **Add environment variables**. Se o botão não aparecer, publique assim mesmo e cadastre depois, em **Project configuration → Environment variables**.

## 2. Cadastrar as variáveis

O nome tem que ser igual, com as mesmas maiúsculas.

| Nome | Onde pegar o valor |
|---|---|
| `SUPABASE_URL` | Supabase, projeto `maria-production`: **Project Settings → Data API**, campo *Project URL* |
| `VITE_SUPABASE_URL` | O mesmo valor de `SUPABASE_URL` |
| `VITE_SUPABASE_ANON_KEY` | Supabase: **Project Settings → API Keys**, chave `anon` (pública) |
| `SUPABASE_SERVICE_KEY` | Na mesma página, chave `service_role` (**secreta**) |
| `ANTHROPIC_API_KEY` | [console.anthropic.com](https://console.anthropic.com), uma chave **nova** (**secreta**) |
| `RESEND_API_KEY` | [resend.com/api-keys](https://resend.com/api-keys) (**secreta**) |

**Não cadastre** `VITE_ANTHROPIC_API_KEY`, `VITE_API_URL` nem `FRONTEND_URL`, mesmo que existam na Vercel. A primeira deixaria a chave da IA à vista de qualquer visitante; as outras duas apontariam para o endereço antigo.

`RESEND_FROM` só entra depois que o domínio estiver verificado (parte 5).

Uma variável nova ou alterada só vale na próxima publicação: **Deploys → Trigger deploy → Deploy project**.

## 3. Escolher o endereço e avisar o Supabase

1. Na Netlify, em **Project configuration → General**, use **Change project name** para escolher o nome. O endereço fica `https://NOME.netlify.app`.
2. No Supabase, abra **Authentication → URL Configuration**:
   - **Site URL:** `https://NOME.netlify.app`
   - **Redirect URLs:** acrescente `https://NOME.netlify.app/**`

Sem o passo 2, o link de login leva ao endereço antigo.

## 4. Conferir

Abra `https://NOME.netlify.app/trpc/healthcheck`. O esperado:

- `"banco":"ok"` e `"chaveDoBanco":"ok"`
- `"chaveDaIA":"configurado"`

`"remetenteDeEmail":"ausente"` é normal até a parte 5. Depois, abra o site, converse com a MarIA e gere um release.

## 5. E-mails: login de clientes e avisos

Sem esta parte, **clientes não conseguem entrar na conta**: o serviço de e-mail que vem com o Supabase só envia o link de login para membros da equipe do projeto. Visitantes continuam usando o chat sem login.

### Enquanto não houver domínio: login pelo Gmail

Resolve só o link de login. Os avisos de pauta aprovada e os e-mails para jornalistas dependem do domínio.

1. Entre na conta do Gmail da MarIA Press e ligue a **verificação em duas etapas**, em [myaccount.google.com/security](https://myaccount.google.com/security).
2. Crie uma **senha de app** em [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords). Ela é diferente da senha normal da conta e deve ser digitada sem espaços.
3. No Supabase, abra **Authentication → Emails → SMTP Settings**, ligue **Enable custom SMTP** e preencha:

| Campo | Valor |
|---|---|
| **Sender email** | o endereço do Gmail da MarIA Press |
| **Sender name** | `MarIA` |
| **Host** | `smtp.gmail.com` |
| **Port** | `465` |
| **Username** | o mesmo endereço do Gmail |
| **Password** | a senha de app |

4. Para conferir, peça um link de login no site com um e-mail que não seja da equipe do projeto.

O Gmail limita os envios por dia, então isto serve para começar, não para muitos clientes.

### Com domínio: solução definitiva

1. Registre o domínio em [registro.br](https://registro.br), com CPF ou CNPJ.
2. Verifique o domínio no Resend: siga [dns-setup.md](dns-setup.md), passos 1 a 3.
3. Na Netlify, crie `RESEND_FROM` com `MarIA <curadoria@mariapress.com.br>` e publique de novo. **Não crie antes de o domínio estar verificado:** o Resend recusaria todos os e-mails.
4. No Supabase, siga o passo 5 do mesmo guia. Ele substitui a configuração do Gmail.

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| A publicação falha com *Exposed secrets detected* | Veja no log qual variável foi encontrada. Se for a chave `anon` do Supabase, ela é pública: siga a orientação do próprio log para liberá-la. Se for qualquer outra, **não libere**: a chave está indo para o site. |
| *Site not available* | O limite mensal do plano gratuito acabou. O site volta no próximo ciclo ou ao assinar um plano. |
| `"banco":"indisponível"` | O projeto do Supabase está pausado ou `SUPABASE_URL` está errada. |
| `"chaveDoBanco":"chave errada"` | Foi usada a chave `anon` no lugar da `service_role`. |
