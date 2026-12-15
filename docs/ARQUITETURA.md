# PRAGMATIC Gestão — Arquitetura

Plataforma de gestão documental, controle preventivo de vencimentos e atendimento contábil.

## Visão geral

```
┌─────────────── Navegador (React + TS + Tailwind) ───────────────┐
│ Painel · Empresas/Dossiê · Documentos · Certidões · Tarefas     │
│ Usuários · Auditoria · Configurações · Pesquisa global          │
└───────────────┬─────────────────────────────┬───────────────────┘
                │ supabase-js (JWT do usuário)│ URLs assinadas (60 s)
┌───────────────▼─────────────┐   ┌───────────▼───────────────────┐
│ PostgreSQL + RLS            │   │ Storage — bucket PRIVADO      │
│ tabelas, visões, RPCs,      │   │ documents/<empresa>/<doc>/<uuid>│
│ triggers de auditoria       │   │ sem UPDATE/DELETE (imutável)  │
│ pg_cron 06:00 (Brasília)    │   └───────────────────────────────┘
└───────────────┬─────────────┘
┌───────────────▼─────────────┐
│ Edge Function admin-users   │  criação/convite de usuários (service role)
└─────────────────────────────┘
```

**Regra central:** toda autorização está no banco (RLS + funções `SECURITY DEFINER` com
checagem explícita). A interface só esconde botões; ela não é a barreira de segurança.

## Fases

| Fase | Escopo | Situação |
|------|--------|----------|
| 1 | Autenticação, layout, empresas, banco, gestão documental, upload/download, categorias, histórico | **Implementada** |
| 2 | Validade, regras de renovação (A/B/C/D), tarefas automáticas, alertas, painel de vencimentos | **Implementada** |
| 3 | Central de solicitações, portal do cliente, biblioteca do cliente, protocolos | **Implementada** |
| 4 | Central de WhatsApp (somente envio manual) | **Implementada** |
| 5 | Relatórios exportáveis (Excel/PDF), indicadores, automações complementares | **Implementada** |

## Banco de dados (Fases 1 e 2)

Migrations em `supabase/migrations/`:

1. `…0001_fase1_fase2_nucleo.sql` — tipos, tabelas, RLS, funções, storage, agendamento.
2. `…0002_dados_iniciais.sql` — categorias, regras padrão, acesso por perfil e parâmetros (sem dados de clientes).
3. `…0003_endurecimento_seguranca.sql` — correções da auditoria de segurança (ver `SEGURANCA.md`).

| Tabela | Função |
|--------|--------|
| `profiles` | Usuário (1:1 com `auth.users`), perfil de acesso, ativo/inativo |
| `role_category_access` | Perfil × grupo de documentos → consulta/edição |
| `companies` | Cadastro completo da empresa (CNPJ validado no banco) |
| `company_contacts` | Contatos e autorização para receber documentos |
| `company_users` | Vínculo cliente ↔ empresa, com registro da autorização expressa |
| `document_categories` | Categorias (societários, fiscais, municipais, profissionais, contábeis) |
| `document_renewal_rules` | Regra **global** por categoria (modalidade, antecedência, alerta) |
| `documents` | O documento da empresa (ex.: "CND Municipal da empresa X") e a regra **individual** |
| `document_versions` | Cada arquivo emitido. Nunca sobrescrito; a anterior fica `is_current = false` |
| `renewal_tasks` | Tarefas de renovação; índice único `(document_id, cycle_expiry_date)` garante idempotência |
| `task_events` | Histórico da tarefa (status, responsável, notas, condição, versão anexada) |
| `notifications` | Notificações internas com `dedup_key` (sem duplicidade) |
| `audit_logs` | Auditoria: quem, quando, ação, registro, valores anteriores/novos, downloads |
| `system_settings` | Extensões permitidas, ZIP, tamanho máximo, retenção |
| `job_runs` | Registro de cada execução da rotina diária |

Visões `v_documents` e `v_tasks` usam `security_invoker`, então respeitam o RLS.

### Modalidades de renovação

| | Modalidade | Comportamento no banco |
|-|-----------|------------------------|
| A | Antecipada | Tarefa criada em `vencimento − antecedência` |
| B | Após vencimento | Tarefa criada em `vencimento + 1`; **nova versão recusada antes disso** (`add_document_version`) |
| C | Condicional | Tarefa criada como `aguardando_condicao`; só é liberada por `set_renewal_condition` (com justificativa) |
| D | Sem renovação automática | Apenas alertas de vencimento |

A antecedência e o alerta vêm da categoria e podem ser sobrescritos por documento (`null` = padrão).

### Situação do documento

Calculada em `compute_document_status` a cada gravação e pela rotina diária:
`valido → proximo_vencimento → renovacao_programada / aguardando_regularizacao → aguardando_emissao / vencido`,
além de `suspenso` e `dispensado` (manuais).

### Rotina diária

`run_daily_renewal_check()` roda às 06:00 (Brasília) via `pg_cron`, sem depender de usuário conectado:
cria tarefas conforme a modalidade, gera alertas (a vencer, vencido, tarefa atrasada) e recalcula as situações.
Rodar duas vezes no mesmo dia não duplica nada (testado). Também pode ser executada em Configurações → Sistema.

### Fluxo do exemplo (Joana — CND Municipal, vence 25/01/2027, 7 dias)

1. 18/01 06:00 — a rotina cria a tarefa (antecipada) e notifica o responsável.
2. O funcionário abre a tarefa, acessa o portal da Prefeitura pelo link e emite a certidão.
3. "Anexar documento emitido": upload no bucket privado → `add_document_version` cria a v2,
   arquiva a v1, atualiza a validade e conclui a tarefa na mesma transação.
4. O painel e o dossiê da empresa passam a mostrar "Válido". *(Portal do cliente: Fase 3.)*

## Fase 3 — implementada (migration `…0004_fase3_solicitacoes_portal.sql`)

### Banco de dados
- Enum `request_status`: recebida, documento_disponivel, em_analise, em_emissao, aguardando_regularizacao,
  aguardando_cliente, concluida, nao_emitida.
- `document_requests`: protocolo sequencial `PRG-AAAA-000001`, empresa, canal (`portal` | `equipe`), categoria ou
  descrição livre ("Outro"), observações do cliente, status, prioridade, responsável, prazo, vínculo com documento
  e tarefa, data de encerramento. É auditada.
- `request_messages`: conversa cliente ↔ equipe. `internal = true` marca notas que o cliente nunca vê.
  `kind = 'sistema'` marca as mudanças de status registradas automaticamente.
- Trigger de guarda: status e vínculos só mudam pelas RPCs (contexto confiável). Um `UPDATE` direto não altera esses campos.

### Regras
- `create_document_request` (cliente ou equipe), com limite de 20 solicitações por dia para cada cliente:
  - se a empresa já tem documento **válido, visível e com arquivo** → status "Documento disponível" na hora;
  - senão, cria o documento (se faltar) e uma **tarefa manual** de prioridade alta, ou reaproveita a tarefa aberta.
    Assim não há tarefa duplicada. Se a tarefa aguarda condição, a solicitação fica "Aguardando regularização";
  - a equipe é notificada.
- A tarefa vinculada move a solicitação automaticamente (`sync_requests_from_task`):
  - em andamento → "Em emissão";
  - aguardando condição ou pagamento → "Aguardando regularização";
  - concluída (com nova versão anexada) → "Concluída";
  - não emitida ou cancelada → volta para análise, com nota interna.
- `update_request_status` (só equipe):
  - "Não emitida", "Aguardando cliente" e "Aguardando regularização" exigem mensagem ao cliente;
  - "Documento disponível" exige arquivo visível.
- Quando o cliente responde uma solicitação em "Aguardando cliente", ela volta para "Em análise" e a equipe é avisada.

### Portal do cliente
- O cliente só lê o que vem de RPCs que filtram por `is_company_client()`:
  - `portal_companies`;
  - `portal_documents`: só a versão atual, `client_visible`, não restrito e não arquivado; sem observações internas;
  - `portal_request_types`.
- Storage: o cliente lê **apenas o arquivo da versão atual** de documentos visíveis da sua empresa. Cada
  download é auditado (`log_file_access`).
- Telas:
  - **Início**: resumo, últimas atualizações, vencimentos, solicitações e avisos;
  - **Documentos**: biblioteca com busca e download;
  - **Solicitações**: abertura, protocolo e conversa;
  - **Contatos autorizados**.
  - O seletor de empresa aparece para quem acessa mais de uma empresa.
- Equipe: menu **Solicitações** (fila com filtros), detalhe com conversa, notas internas e mudança de status,
  aba Solicitações no dossiê da empresa, indicadores e gráfico semanal no painel, protocolos na pesquisa global.

## Fase 4 — implementada (migration `…0005_fase4_whatsapp_manual.sql`)

Decisões do cliente: **só envio manual** (sem API oficial da Meta) e **link de documento com validade de 24 horas**.
O sistema **nunca** declara envio que não aconteceu.

### Banco de dados
- `company_contacts`: novos campos `whatsapp_consent_at`, `whatsapp_consent_source` e `whatsapp_consent_by`. O
  trigger `company_contacts_consent` aplica as regras:
  - autorizar exige número válido com DDD (`normalize_whatsapp` → E.164) e a origem do consentimento.
    Quando é o próprio cliente que autoriza no portal, a origem é registrada automaticamente;
  - trocar o número autorizado exige novo consentimento. Uma origem já registrada não pode ser reescrita.
    Desautorizar apaga o consentimento, e a auditoria guarda o histórico;
  - autorizações feitas antes da Fase 4 ficaram marcadas como "revisar origem".
- `whatsapp_templates`: modelos com as variáveis `{contato} {empresa} {documento} {validade} {protocolo} {link}`.
  Só o administrador altera.
- `whatsapp_messages`: um registro por mensagem preparada. Status:
  - `preparada`;
  - `confirmada_pelo_usuario` (grava quem e quando);
  - `descartada` (grava o motivo).
  Não há "enviada", "entregue" nem "lida". O token do link não fica gravado: o texto guardado mostra só o início do endereço.
- `document_share_links`:
  - guarda só o hash SHA-256 do token (256 bits aleatórios);
  - fica presa à versão enviada;
  - expira em `whatsapp_link_hours` horas (padrão 24; ajustável de 1 a 72 em Configurações);
  - pode ser revogada e conta os acessos.
- Nenhuma dessas tabelas aceita gravação direta. Tudo passa por RPCs:
  - `prepare_whatsapp_message` (só equipe):
    - exige contato com consentimento;
    - o documento, ou a solicitação, tem de ser da mesma empresa do contato, e a pessoa precisa poder ler o grupo dele;
    - não gera link para documento restrito, arquivado ou sem arquivo;
  - `confirm_whatsapp_message`: só a partir de `preparada`. Ao descartar, o link é cancelado. Ao confirmar
    uma mensagem ligada a uma solicitação, grava uma nota interna nela;
  - `revoke_share_link`;
  - `consume_share_link`: executável **apenas** pela `service_role` (Edge Function). Valida o token,
    a expiração e a revogação, bloqueia documentos que viraram restritos ou foram arquivados e audita o download.
- Visão `v_whatsapp_messages`. A política de auditoria passou a incluir solicitações, mensagens e links.

### Edge Function `share` (pública, `verify_jwt = false`)
Recebe o token **no corpo do POST**, chama `consume_share_link` e devolve uma URL assinada de 60 s. A página
`/d/:token` do app só pede o arquivo quando a pessoa clica em "Baixar documento". Assim a prévia de link do
WhatsApp não conta como acesso.

### Telas
- Botão **Enviar por WhatsApp** no documento, na solicitação e no dossiê (aba WhatsApp). O fluxo:
  1. Mostra uma prévia editável e abre o WhatsApp Web (`wa.me`) com o texto pronto.
  2. Depois pergunta **"Você enviou a mensagem?"**: Sim, enviei / Não enviei / Decidir depois.
- **Central de WhatsApp**: histórico com filtros, mensagens pendentes de confirmação, situação e acessos do link, e cancelamento do link.
- **Configurações**: modelos de WhatsApp e validade do link.
- **Contatos**: origem do consentimento obrigatória para a equipe; exibição da data e da origem.

## Fase 5 — implementada (migration `…0006_fase5_relatorios_automacoes.sql`)

### Relatórios (menu Relatórios)
Os relatórios só leem dados existentes. Cada um mostra os filtros aplicados e a data/hora de geração, em horário de Brasília.

| Relatório | Fonte | Quem vê |
|---|---|---|
| Vencimentos (vencidos, até 7/15/30/60/90 dias, sem validade) | `v_documents` | Equipe, por grupo |
| Situação documental da empresa (dossiê) | `v_documents` | Equipe, por grupo |
| Tarefas e produtividade por responsável | `report_productivity` | Equipe, por grupo |
| Solicitações (lista + tempo médio de atendimento) | `v_requests` + `report_requests_summary` | Equipe |
| Envios por WhatsApp | `report_whatsapp_summary` | Equipe, por grupo |
| Acessos e downloads (LGPD) | `audit_logs` | Administrador |

- As funções `report_*` são `SECURITY INVOKER`: cada pessoa vê nos relatórios o mesmo que vê nas telas.
- **Excel**: gerador próprio (`src/lib/export/xlsx.ts`), sem dependências. A biblioteca `exceljs` foi avaliada e
  descartada porque traz dependências com vulnerabilidades conhecidas (o `npm audit` continua com 0).
  - O arquivo tem cabeçalho congelado e filtro automático; números e percentuais saem como valores numéricos.
  - Textos nunca viram fórmula: `=...` é gravado como texto.
- **PDF**: janela de impressão com a identidade PRAGMATIC (cabeçalho, filtros, data, "Página X de Y") e
  "Salvar como PDF". Nenhum dado é enviado a serviço externo.
- **Registro**: `log_report_export` grava cada exportação (relatório, formato, filtros, linhas, quem e quando)
  **antes** de gerar o arquivo. Se o registro falhar, não há exportação. A tabela `report_exports` não aceita
  alteração nem exclusão. O administrador vê "Exportações recentes"; o restante da equipe vê só as próprias.

### Automações complementares (Configurações → Sistema e rotinas)
`run_complementary_automations()`, agendada no pg_cron (`pragmatic-automations`) todos os dias às 06:15 de
Brasília. Também pode ser executada manualmente.
- **Solicitação parada**: sem mensagem nem alteração há N dias (padrão 5). O aviso vai para o responsável ou,
  se não houver, para a equipe. Repete no máximo uma vez a cada N dias parados.
- **WhatsApp sem confirmação**: mensagem preparada há mais de 24 h. Um lembrete por mensagem para quem a preparou.
- As duas são idempotentes (`dedup_key`), podem ser ligadas ou desligadas, e cada execução fica em `job_runs`.
- O resumo semanal por e-mail **não** foi feito: depende de uma integração de e-mail que ainda não existe.
