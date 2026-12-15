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
| 4 | Central de WhatsApp (manual + preparação da API oficial) | Próxima (proposta abaixo) |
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

## Fase 4 — proposta revisada (a aprovar antes de implementar)

Decisões do cliente: **só envio manual** (sem API oficial da Meta nesta fase) e **link de documento válido por 24 horas**.
Objetivo: distribuir documentos e avisos por WhatsApp **sem nunca declarar envio que não aconteceu**.

- `whatsapp_templates`: modelos de mensagem com variáveis (`{empresa}`, `{documento}`, `{validade}`, `{protocolo}`, `{link}`).
- `whatsapp_messages`: um registro por envio. Campos: empresa, contato, telefone (E.164), documento ou versão,
  solicitação, texto final, quem preparou e quando.
  - Status:
    - `preparada`: o link wa.me foi aberto no WhatsApp Web; **nada foi enviado pelo sistema**;
    - `confirmada_pelo_usuario`: alguém da equipe declarou que enviou (grava quem e quando);
    - `descartada`.
  - Não existem os status "enviada", "entregue" ou "lida": o sistema não tem como saber.
- `document_share_links`, para o cliente baixar pelo link recebido:
  - token aleatório e versão do documento;
  - expira em **24 horas**;
  - pode ser revogado e conta os acessos.
  - A Edge Function `share` valida o token e devolve uma URL assinada de 60 s. Cada acesso é auditado.
- Consentimento: `company_contacts.whatsapp_opt_in`, com data e origem (LGPD). Só aparecem como destinatários
  os contatos com consentimento.
- Telas:
  - botão "Enviar por WhatsApp" no documento, na solicitação e no dossiê. Ele mostra uma prévia, abre o
    WhatsApp Web e depois pergunta "Você enviou a mensagem?";
  - Central de WhatsApp com o histórico, filtros e status;
  - modelos editáveis em Configurações.
- Fora do escopo: API oficial, envio automático, envio em lote.
