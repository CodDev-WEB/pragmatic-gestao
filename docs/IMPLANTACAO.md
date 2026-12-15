# Implantação: Supabase (São Paulo) + Cloudflare Pages

O banco e a autenticação ficam num projeto Supabase próprio, na região `sa-east-1` (São Paulo).
As telas são um site estático publicado no Cloudflare Pages a partir deste repositório.

## 1. Banco de dados (Supabase)

1. Crie o projeto `pragmatic-gestao` na região **South America (São Paulo)**.
2. Aplique as migrations, em ordem (pasta `supabase/migrations`):
   ```bash
   supabase link --project-ref SEU_PROJECT_REF
   ```
   ```bash
   supabase db push
   ```
3. Publique as funções:
   ```bash
   supabase functions deploy admin-users
   ```
   ```bash
   supabase functions deploy share --no-verify-jwt
   ```
4. Em **Authentication → Sign In / Providers**, deixe o cadastro público **desativado**.
5. Crie o primeiro usuário em **Authentication → Users**. Ele vira administrador automaticamente.
   Faça isso antes de divulgar o endereço do site.
6. Rode os avisos de segurança e desempenho do Supabase (Advisors) e confira os jobs do `pg_cron`
   (`select * from cron.job`).

## 2. Site (Cloudflare Pages)

Em **Workers & Pages → Create → Pages → Connect to Git**, escolha o repositório e preencha:

| Campo | Valor |
|---|---|
| Production branch | `main` (ou a branch que for publicada) |
| Framework preset | Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node | 22 (lido do arquivo `.node-version`) |

Variáveis de ambiente (Settings → Variables and Secrets), as duas do tipo **texto**, não segredo:

| Nome | Onde achar |
|---|---|
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → chave `anon` (pública) |

Nunca cadastre a chave `service_role` no Cloudflare: ela daria acesso total ao banco a quem abrisse o site.

O roteamento das páginas (ex.: `/empresas/123`) funciona sem configuração extra: sem um `404.html`,
o Cloudflare Pages entrega o `index.html` para qualquer caminho.

## 3. Ligar um ao outro

1. Supabase → **Authentication → URL Configuration**:
   - Site URL: o endereço do Pages (ex.: `https://pragmatic-gestao.pages.dev`, ou o domínio próprio);
   - Redirect URLs: o mesmo endereço com `/**` no fim. É para onde volta o link de redefinição de senha.
2. Em `public/_headers`, troque `*.supabase.co` pelo endereço exato do projeto
   (ex.: `https://abcd1234.supabase.co` e `wss://abcd1234.supabase.co`) e publique de novo.

## Cabeçalhos de segurança

O arquivo `public/_headers` vai junto no build e o Cloudflare Pages o aplica a todas as respostas:
`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`,
`Permissions-Policy` e HSTS. A política foi testada com o build de produção: login, painel, empresas,
certidões, WhatsApp, relatórios, solicitações, tarefas, auditoria e portal do cliente funcionaram sem
nenhum bloqueio.

## Depois de publicar

- [ ] Entrar com o administrador e criar os usuários da equipe pela tela Usuários.
- [ ] Ativar backups diários / PITR no plano do Supabase.
- [ ] Conferir o restante do checklist em `docs/SEGURANCA.md`.
