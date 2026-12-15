# PRAGMATIC Gestão

Plataforma de gestão documental, controle preventivo de certidões e atendimento contábil da
**PRAGMATIC – Contabilidade, Perícia e Auditoria**.

Em vez de esperar o cliente pedir uma certidão, o sistema acompanha a validade, cria a tarefa de
renovação no momento certo (respeitando a regra de cada órgão) e mantém o documento atualizado e versionado.

**Estado atual:** Fases 1 e 2 (empresas, gestão documental, regras de renovação, tarefas automáticas, alertas,
auditoria). Detalhes em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md), [`docs/SEGURANCA.md`](docs/SEGURANCA.md) , [`docs/UI.md`](docs/UI.md) (acessibilidade) e [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) (tokens, componentes, heurísticas).

## Stack

React 18 + TypeScript + Tailwind (Vite) · Supabase (PostgreSQL, Auth, Storage, RLS, Edge Functions, pg_cron).

## Como rodar

Para publicar (Supabase em São Paulo + Cloudflare Pages), siga [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md).

1. Crie um projeto no Supabase e aplique as migrations, em ordem:
   ```bash
   supabase link --project-ref SEU_PROJECT_REF
   ```
   ```bash
   supabase db push
   ```
2. Publique as funções de criação de usuários e de links de documento:
   ```bash
   supabase functions deploy admin-users
   ```
   ```bash
   supabase functions deploy share --no-verify-jwt
   ```
3. Em Auth, **desative o cadastro público** e crie o primeiro usuário. Ele vira administrador automaticamente.
4. Configure o frontend:
   ```bash
   cp .env.example .env.local
   ```
   Preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` e depois rode:
   ```bash
   npm install
   ```
   ```bash
   npm run dev
   ```

## Módulos implementados

- **Painel**: indicadores, alertas prioritários, próximas renovações, gráficos por situação, categoria, empresa e produtividade.
- **Empresas**: cadastro completo (CNPJ validado, sócios, CNAEs, responsável interno), busca, dossiê com abas.
- **Documentos e certidões**: upload versionado (nada é sobrescrito), filtros, visualização e download com URL assinada.
- **Regras de renovação A/B/C/D**: globais por categoria e individuais por documento.
- **Central de tarefas**: criadas automaticamente pela rotina diária, roteiro de execução, conclusão ao anexar o documento.
- **Central de solicitações** (Fase 3): protocolo `PRG-AAAA-000001`, fila com responsável e prazo, conversa com
  notas internas, status sincronizado com a tarefa de emissão.
- **Portal do cliente** (Fase 3): situação documental, biblioteca para download (só a versão atual), solicitações e
  contatos autorizados. Funciona em celular.
- **Central de WhatsApp** (Fase 4, envio manual):
  - o sistema abre o WhatsApp Web com o texto pronto e registra quem declarou o envio;
  - links de documento valem 24 h, podem ser cancelados e têm cada acesso auditado;
  - modelos de mensagem são editáveis;
  - só recebem mensagens contatos com consentimento.
- **Relatórios** (Fase 5): vencimentos, situação por empresa, produtividade, solicitações, WhatsApp e acessos
  (LGPD). Exportação em Excel e PDF, com registro de cada exportação.
- **Automações complementares** (Fase 5): avisos de solicitação parada e de WhatsApp sem confirmação.
- **Notificações internas**, **pesquisa global**, **usuários e perfis**, **auditoria completa**, **configurações**.

Testes de banco (regras, ataques de autorização e portal):

```bash
PGHOST=/tmp PGPORT=5433 PGUSER=postgres ./supabase/tests/run.sh
```

Não há dados fictícios: empresas de demonstração, se criadas, recebem o selo "Demonstração".
