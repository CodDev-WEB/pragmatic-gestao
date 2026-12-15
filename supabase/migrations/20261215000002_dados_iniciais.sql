-- =============================================================================
-- Dados iniciais de configuração (não são dados de clientes).
-- Categorias, regras de renovação padrão, acesso por perfil e parâmetros.
-- Todos os prazos podem ser alterados em Configurações.
-- =============================================================================

insert into public.role_category_access (role, category_group, can_read, can_write) values
  ('contabil',    'societario',   true, false),
  ('contabil',    'fiscal',       true, false),
  ('contabil',    'municipal',    true, false),
  ('contabil',    'profissional', true, false),
  ('contabil',    'contabil',     true, true),
  ('contabil',    'outros',       true, true),
  ('fiscal',      'fiscal',       true, true),
  ('fiscal',      'societario',   true, false),
  ('fiscal',      'outros',       true, false),
  ('legalizacao', 'societario',   true, true),
  ('legalizacao', 'municipal',    true, true),
  ('legalizacao', 'profissional', true, true),
  ('legalizacao', 'fiscal',       true, false),
  ('legalizacao', 'outros',       true, true),
  ('atendimento', 'societario',   true, false),
  ('atendimento', 'fiscal',       true, false),
  ('atendimento', 'municipal',    true, false),
  ('atendimento', 'profissional', true, false),
  ('atendimento', 'contabil',     true, false),
  ('atendimento', 'outros',       true, false)
on conflict do nothing;

-- name, grupo, exige validade, certidão, licença, emissor, portal, ordem
insert into public.document_categories
  (name, category_group, requires_expiry, is_certificate, is_license, default_issuer, issuer_portal_url, sort_order, is_system)
values
  -- Societários
  ('Contrato Social',                     'societario', false, false, false, 'Junta Comercial', null, 10, true),
  ('Alteração Contratual',                'societario', false, false, false, 'Junta Comercial', null, 11, true),
  ('Requerimento de Empresário',          'societario', false, false, false, 'Junta Comercial', null, 12, true),
  ('Cartão CNPJ',                         'societario', false, false, false, 'Receita Federal',
     'https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp', 13, true),
  ('QSA',                                 'societario', false, false, false, 'Receita Federal', null, 14, true),
  ('NIRE',                                'societario', false, false, false, 'Junta Comercial', null, 15, true),
  ('DBE',                                 'societario', false, false, false, 'Receita Federal', null, 16, true),
  ('Comprovante de Inscrição',            'societario', false, false, false, null, null, 17, true),
  -- Fiscais
  ('CND Federal',                         'fiscal', true, true, false, 'Receita Federal / PGFN',
     'https://solucoes.receita.fazenda.gov.br/servicos/certidaointernet/pj/emitir', 20, true),
  ('CND Estadual',                        'fiscal', true, true, false, 'Secretaria da Fazenda Estadual', null, 21, true),
  ('CND Municipal',                       'fiscal', true, true, false, 'Prefeitura Municipal', null, 22, true),
  ('CRF FGTS',                            'fiscal', true, true, false, 'Caixa Econômica Federal',
     'https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf', 23, true),
  ('CNDT',                                'fiscal', true, true, false, 'Tribunal Superior do Trabalho',
     'https://cndt-certidao.tst.jus.br/inicio.faces', 24, true),
  ('Certidão de Falência e Concordata',   'fiscal', true, true, false, 'Tribunal de Justiça', null, 25, true),
  ('Comprovante de Regularidade Fiscal',  'fiscal', false, true, false, null, null, 26, true),
  -- Municipais
  ('Alvará de Funcionamento',             'municipal', true, false, true, 'Prefeitura Municipal', null, 30, true),
  ('Inscrição Municipal',                 'municipal', false, false, false, 'Prefeitura Municipal', null, 31, true),
  ('Licença Sanitária',                   'municipal', true, false, true, 'Vigilância Sanitária', null, 32, true),
  ('Licença Ambiental',                   'municipal', true, false, true, 'Órgão Ambiental', null, 33, true),
  ('Habite-se',                           'municipal', false, false, true, 'Prefeitura Municipal', null, 34, true),
  -- Profissionais
  ('Registro em Conselho',                'profissional', false, false, true, 'Conselho Profissional', null, 40, true),
  ('Certidão de Regularidade Profissional','profissional', true, true, false, 'Conselho Profissional', null, 41, true),
  ('Responsabilidade Técnica',            'profissional', true, false, true, 'Conselho Profissional', null, 42, true),
  -- Contábeis
  ('Balancete',                           'contabil', false, false, false, 'PRAGMATIC', null, 50, true),
  ('Balanço Patrimonial',                 'contabil', false, false, false, 'PRAGMATIC', null, 51, true),
  ('DRE',                                 'contabil', false, false, false, 'PRAGMATIC', null, 52, true),
  ('Relatório Contábil',                  'contabil', false, false, false, 'PRAGMATIC', null, 53, true),
  ('Declaração',                          'contabil', false, false, false, null, null, 54, true),
  ('Demonstrativo',                       'contabil', false, false, false, 'PRAGMATIC', null, 55, true),
  ('Outros documentos',                   'outros', false, false, false, null, null, 90, true)
on conflict (name) do nothing;

-- Regras padrão de renovação
insert into public.document_renewal_rules (category_id, renewal_mode, lead_days, alert_days, instructions)
select c.id, r.mode::public.renewal_mode, r.lead, r.alert, r.instr
  from (values
    ('CND Federal',   'antecipada', 7, 15, 'Emitir a certidão no portal da Receita Federal, conferir a razão social e o CNPJ e anexar o PDF.'),
    ('CND Estadual',  'antecipada', 7, 15, 'Emitir no portal da SEFAZ do estado da empresa e anexar o PDF.'),
    ('CND Municipal', 'antecipada', 7, 15, 'Emitir no portal da Prefeitura do município da empresa e anexar o PDF.'),
    ('CRF FGTS',      'antecipada', 7, 15, 'Consultar e emitir o CRF no portal da Caixa e anexar o PDF.'),
    ('CNDT',          'antecipada', 7, 15, 'Emitir a CNDT no portal do TST e anexar o PDF.'),
    ('Certidão de Falência e Concordata', 'antecipada', 7, 15, 'Solicitar no Tribunal de Justiça competente.'),
    ('Alvará de Funcionamento', 'sem_renovacao', 30, 30, 'Verificar requisitos de renovação junto à Prefeitura.'),
    ('Licença Sanitária',       'sem_renovacao', 30, 30, 'Verificar requisitos junto à Vigilância Sanitária.'),
    ('Licença Ambiental',       'sem_renovacao', 60, 60, 'Verificar requisitos junto ao órgão ambiental.'),
    ('Certidão de Regularidade Profissional', 'antecipada', 7, 15, 'Emitir no portal do conselho profissional.'),
    ('Responsabilidade Técnica', 'sem_renovacao', 30, 30, null)
  ) as r(cat, mode, lead, alert, instr)
  join public.document_categories c on c.name = r.cat
on conflict (category_id) do nothing;

-- Categorias sem regra explícita recebem "controle sem renovação automática".
insert into public.document_renewal_rules (category_id, renewal_mode, lead_days, alert_days)
select id, 'sem_renovacao', 7, 30 from public.document_categories
on conflict (category_id) do nothing;

insert into public.system_settings (key, value, description) values
  ('allowed_extensions', '["pdf","doc","docx","xls","xlsx","xml","jpg","jpeg","png"]',
     'Extensões de arquivo aceitas no upload'),
  ('allow_zip', 'false', 'Permitir upload de arquivos ZIP'),
  ('max_file_mb', '25', 'Tamanho máximo de arquivo (MB)'),
  ('email_notifications', 'false', 'Enviar notificações também por e-mail (integração futura)'),
  ('retention_years', '10', 'Prazo mínimo de retenção documental (anos)')
on conflict (key) do nothing;
