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
| 3 | Central de solicitações, portal do cliente, biblioteca do cliente, protocolos | Próxima (ver abaixo) |
| 4 | Central de WhatsApp (manual + preparação da API oficial) | Planejada |
| 5 | Relatórios exportáveis (Excel/PDF), indicadores, automações complementares | Planejada |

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

## Fase 3 — proposta (a aprovar antes de implementar)

- `document_requests` (protocolo sequencial `PRG-AAAA-000001`, empresa, tipo de documento, status, responsável).
- `request_messages` (comentários cliente ↔ equipe; flag `internal` para notas que o cliente não vê).
- Visões `portal_companies` / `portal_documents`, que expõem ao cliente só colunas seguras
  (sem `internal_notes`, `notes` nem documentos `restricted` ou com `client_visible = false`),
  filtradas por `is_company_client()`.
- Política de leitura no storage para clientes: só arquivos da versão **atual** de documentos visíveis da sua empresa.
- RPC `create_document_request`: se existir documento válido, a solicitação já é marcada como "Documento disponível".
  Senão, cria uma tarefa manual e notifica o responsável interno.
