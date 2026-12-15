# Segurança — PRAGMATIC Gestão

Revisão feita com a metodologia do repositório [trilwu/secskills](https://github.com/trilwu/secskills):
`auditing-code-for-vulnerabilities`, `testing-apis` (BOLA / autorização por objeto) e `auditing-supply-chain`.
Seguimos a regra do repositório de só registrar achados com **impacto demonstrado**: cada falha abaixo
foi explorada num Postgres local antes da correção e bloqueada depois.

## Achados e correções (migration `…0003_endurecimento_seguranca.sql`)

| # | Falha (antes) | Impacto demonstrado | Correção |
|---|---------------|---------------------|----------|
| S1a | `UPDATE` de tarefa com `with check (true)` permitia trocar `document_id` | Tarefa "migrava" para outro documento | Colunas estruturais imutáveis + `with check` igual ao `using` |
| S1b | `resulting_version_id` aceitava qualquer versão | Concluir a renovação com o arquivo de **outro** documento, sem emitir nada | A versão precisa pertencer ao documento da tarefa |
| S1c | `add_document_version(p_task_id)` aceitava tarefa de outro documento | Registro de evento em tarefa alheia | Valida o vínculo tarefa ↔ documento |
| S2a | `UPDATE documents set current_version_id = …` direto | Apontar a versão "atual" para um arquivo antigo ou de outro documento | Só muda via `add_document_version` (contexto confiável) |
| S2b | `UPDATE documents set company_id = …` | Mover documento e histórico para outra empresa | Bloqueado |
| S2c | `UPDATE documents set condition_met = true` | Liberar renovação condicional sem justificativa nem registro | Só via `set_renewal_condition` |
| S3 | Auditoria visível a toda a equipe | Perfil Fiscal lia títulos e observações de documentos contábeis que não pode ver | Auditoria filtrada pelo que o usuário consegue ler |
| S4 | `log_file_access` sem checagem | Qualquer usuário gravava registros falsos de download | Exige permissão de leitura do arquivo |
| D1 | `react-router` ≤ 7.18.2 (alta: open redirect, ReDoS) | Dependência de produção vulnerável | Atualizado para 7.18.7 |
| D2 | `vite`/`esbuild` (moderada, só desenvolvimento) | Servidor de dev | Atualizado para Vite 8 — `npm audit`: 0 vulnerabilidades |

Já estava correto: leitura de arquivos no storage por grupo (tentativa A8 retornou 0 objetos),
cliente sem acesso às tabelas, bucket privado, versões sem `UPDATE`/`DELETE`.

## Controles existentes

- **RLS em todas as tabelas**; perfis × grupos de documentos configuráveis (`role_category_access`).
- **Arquivos**: bucket privado, caminho `<empresa>/<documento>/<uuid>.<ext>`, sem sobrescrita nem exclusão,
  URLs assinadas de 60 s, todo download e visualização auditados. Extensões e tamanho são validados no
  cliente, no bucket (MIME + 25 MB) e na RPC.
- **Perfis**: o próprio usuário não altera papel, e-mail nem situação; o sistema mantém sempre um admin ativo.
- **Funções**: RPCs sensíveis revogadas de `anon`; `SECURITY DEFINER` sempre com `search_path` fixo.
- **Auditoria**: trigger genérico grava só os campos alterados; rotinas aparecem como "Sistema".
- **Portal do cliente (Fase 3)**:
  - o cliente não lê nenhuma tabela interna; só usa RPCs filtradas por `is_company_client()`;
  - não vê notas internas, documentos restritos ou ocultos, nem versões antigas no storage;
  - não altera status: o trigger de guarda exige o contexto confiável das RPCs;
  - não escreve em solicitação encerrada nem de outra empresa;
  - tem limite de 20 solicitações por dia.
  - Testado em `supabase/tests/30_fase3_portal.sql`.
- **WhatsApp (Fase 4)**:
  - o sistema só abre o WhatsApp Web; o envio é declarado pela pessoa, com nome e hora, e nunca é presumido;
  - só recebem mensagem contatos com consentimento (data, origem e autor imutáveis);
  - o link de documento tem token de 256 bits, do qual só o hash fica gravado (nem a mensagem nem a auditoria
    guardam o token); expira em 24 h, é revogável e audita cada acesso;
  - `consume_share_link` só é executável pela `service_role`;
  - documentos restritos ou arquivados nunca saem por link, nem depois de enviados.
  - Testado em `supabase/tests/40_fase4_whatsapp.sql`.
- **Relatórios (Fase 5)**:
  - as funções `report_*` respeitam a RLS de quem consulta;
  - "Acessos e downloads" é restrito ao administrador, no banco e na tela;
  - toda exportação é registrada antes de o arquivo ser gerado, e o registro é imutável;
  - os arquivos são gerados no navegador, sem serviços externos e sem dependências novas;
  - textos no Excel nunca viram fórmula.
  - Testado em `supabase/tests/50_fase5_relatorios.sql`.
- **LGPD**: observações internas nunca saem do perfil equipe; vínculo cliente ↔ empresa exige registro da autorização.

## Checklist de implantação (obrigatório)

- [ ] Supabase → Auth → **desativar cadastro público** (o 1º usuário criado vira administrador).
- [ ] Criar o 1º usuário (admin) pelo painel do Supabase **antes** de divulgar a URL.
- [ ] Confirmar que `pg_cron` está habilitado e os jobs `pragmatic-renewal-check` e `pragmatic-automations` existem (`select * from cron.job`).
- [ ] Publicar as Edge Functions `admin-users` e `share` (`supabase functions deploy admin-users` e
      `supabase functions deploy share --no-verify-jwt`). A `share` é pública por desenho: a segurança está no token.
- [ ] Revisar os contatos marcados "Registrado antes da Fase 4 — revisar origem do consentimento".
- [ ] Nunca colocar a `service_role` key no frontend nem no `.env.local`.
- [ ] Ativar backups diários / PITR no plano do Supabase (rotina de backup).
- [ ] Rodar `get_advisors` (segurança e performance) do Supabase após aplicar as migrations.
- [x] Cabeçalhos `Content-Security-Policy`, `X-Frame-Options: DENY` e `Referrer-Policy` no host do frontend:
      ficam em `public/_headers` (Cloudflare Pages). Falta trocar `*.supabase.co` pelo endereço exato do projeto.

## Plugins de segurança (opcional)

O secskills pode ser instalado no Claude Code para auditorias futuras. Os comandos são do próprio repositório
e só o usuário pode executá-los:

```
/plugin marketplace add trilwu/secskills
/plugin install secskills-core@secskills-marketplace
/plugin install secskills-offense@secskills-marketplace
/reload-plugins
```

Para este projeto, as skills mais úteis são `auditing-code-for-vulnerabilities`, `reviewing-code-changes`
(antes de cada fase), `testing-apis` e `testing-web-applications` (contra o ambiente de homologação, com autorização).
O repositório não tem conteúdo específico de Supabase/RLS; para isso, use também `npx skills add supabase/agent-skills`.
