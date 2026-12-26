# Configuração de SPF + DKIM + DMARC no Registro.br

## Objetivo
Garantir que os e-mails enviados pela MarIA (via Resend) não caiam em spam e tenham autenticidade verificada.

---

## Pré-requisitos
- Acesso ao painel do [Registro.br](https://registro.br) com permissão para editar DNS
- Conta no [Resend](https://resend.com) (free tier permite 100 e-mails/dia)
- Domínio `mariapress.com.br` já registrado. Ainda não tem? Registre em [registro.br](https://registro.br) e, enquanto isso, use o [login pelo Gmail](NETLIFY.md#enquanto-não-houver-domínio-login-pelo-gmail)

---

## Passo 1: Cadastrar o Domínio no Resend

1. Acesse [resend.com/domains](https://resend.com/domains)
2. Clique em **"Add Domain"**
3. Digite: `mariapress.com.br`
4. O Resend vai gerar **3 registros DNS** que você precisa adicionar. Anote-os!

---

## Passo 2: Adicionar os Registros DNS no Registro.br

### Acessando o Painel DNS

1. Faça login em [registro.br](https://registro.br)
2. Clique no domínio `mariapress.com.br`
3. Na aba **"DNS"**, clique em **"Editar zona"**
4. Adicione os registros abaixo um por um:

---

### 2.1 — Registro SPF (TXT)

| Campo | Valor |
| :--- | :--- |
| **Nome** | `mariapress.com.br` (ou deixe em branco/@ dependendo da interface) |
| **Tipo** | `TXT` |
| **Valor** | `v=spf1 include:amazonses.com ~all` |

> [!NOTE]
> Se já existir um registro SPF, **não crie outro**. Combine-os no mesmo TXT.  
> Ex: `v=spf1 include:_spf.google.com include:amazonses.com ~all`

---

### 2.2 — Registro DKIM (CNAME)

O Resend vai gerar um CNAME específico. Os valores serão semelhantes a:

| Campo | Valor |
| :--- | :--- |
| **Nome** | `resend._domainkey.mariapress.com.br` |
| **Tipo** | `CNAME` |
| **Valor** | *(copie exatamente o que o painel do Resend informar)* |

> [!IMPORTANT]
> No Registro.br, **não inclua o domínio principal no campo "Nome"** se a interface já o adicionar automaticamente. Nesse caso, coloque apenas `resend._domainkey`.

---

### 2.3 — Registro DMARC (TXT)

| Campo | Valor |
| :--- | :--- |
| **Nome** | `_dmarc.mariapress.com.br` (ou apenas `_dmarc`) |
| **Tipo** | `TXT` |
| **Valor** | `v=DMARC1; p=none; rua=mailto:mariapress.comunica@gmail.com` |

> [!TIP]
> A política `p=none` é a mais permissiva (apenas monitora). Quando tiver confiança de que tudo funciona, você pode mudar para `p=quarantine` ou `p=reject`.

---

## Passo 3: Verificar no Resend

1. Volte ao painel do Resend em [resend.com/domains](https://resend.com/domains)
2. Clique em **"Verify DNS Records"**
3. Aguarde a propagação (geralmente de **5 minutos a 48 horas**)
4. Quando todos os 3 registros estiverem marcados com ✅, o domínio está validado!

---

## Passo 4: Configurar o Remetente na Hospedagem

Não é preciso mexer no código. Cadastre nas variáveis de ambiente (Netlify: **Project configuration → Environment variables**; Vercel: **Settings → Environment Variables**):

| Nome | Valor |
| :--- | :--- |
| `RESEND_API_KEY` | a chave criada em [resend.com/api-keys](https://resend.com/api-keys) |
| `RESEND_FROM` | `MarIA <curadoria@mariapress.com.br>` |
| `MARIA_PRESS_EMAIL` | o e-mail que recebe as pautas novas |

Depois faça um novo deploy (Netlify: **Deploys → Trigger deploy**; Vercel: **Deployments → ⋯ → Redeploy**).

> [!IMPORTANT]
> Sem `RESEND_FROM`, o sistema usa o remetente de teste do Resend, que só entrega para o dono da conta: clientes e jornalistas não recebem nada.

---

## Passo 5: Enviar o Link de Login pelo Resend

O serviço de e-mail que vem com o Supabase só envia para membros da equipe do projeto. Sem este passo, **clientes não conseguem entrar na conta**.

No Supabase, abra **Authentication → Emails → SMTP Settings**, ligue **Enable custom SMTP** e preencha:

| Campo | Valor |
| :--- | :--- |
| **Sender email** | `curadoria@mariapress.com.br` |
| **Sender name** | `MarIA` |
| **Host** | `smtp.resend.com` |
| **Port** | `465` |
| **Username** | `resend` |
| **Password** | uma chave criada em [resend.com/api-keys](https://resend.com/api-keys) |

Para testar, peça um link de login no site com um e-mail que não seja da equipe.

---

## Verificação Final

Depois de tudo configurado, use estas ferramentas para validar:

- **MX Toolbox**: [mxtoolbox.com/spf.aspx](https://mxtoolbox.com/spf.aspx) — digite `mariapress.com.br`
- **DKIM Validator**: [mxtoolbox.com/dkim.aspx](https://mxtoolbox.com/dkim.aspx) — use selector `resend`
- **DMARC Check**: [mxtoolbox.com/dmarc.aspx](https://mxtoolbox.com/dmarc.aspx) — digite `mariapress.com.br`

Se todos retornarem "Pass", seus e-mails estão blindados contra spam! 🛡️
