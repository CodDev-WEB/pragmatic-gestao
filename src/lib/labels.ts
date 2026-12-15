import type { AppRole, RequestStatus, TemplatePurpose, WhatsAppStatus, CategoryGroup, ContractStatus, DocumentStatus, RenewalMode, TaskPriority, TaskStatus } from './types';

export type Tone = 'green' | 'amber' | 'blue' | 'red' | 'slate' | 'violet' | 'orange';

export const ROLE_LABEL: Record<AppRole, string> = {
  admin: 'Administrador', contabil: 'Contábil', fiscal: 'Fiscal', legalizacao: 'Legalização',
  atendimento: 'Atendimento', cliente: 'Cliente',
};

export const GROUP_LABEL: Record<CategoryGroup, string> = {
  societario: 'Societários', fiscal: 'Fiscais', municipal: 'Municipais',
  profissional: 'Profissionais', contabil: 'Contábeis', outros: 'Outros',
};

export const MODE_LABEL: Record<RenewalMode, string> = {
  antecipada: 'A · Renovação antecipada',
  apos_vencimento: 'B · Renovação após vencimento',
  condicional: 'C · Renovação condicional',
  sem_renovacao: 'D · Controle sem renovação automática',
};

export const MODE_HELP: Record<RenewalMode, string> = {
  antecipada: 'Cria a tarefa de renovação X dias antes do vencimento.',
  apos_vencimento: 'Bloqueia a emissão antecipada; a tarefa é criada no dia seguinte ao vencimento.',
  condicional: 'A tarefa só é liberada quando a condição (pagamento, regularização, autorização) for atendida.',
  sem_renovacao: 'Apenas acompanha a validade e alerta o responsável.',
};

export const DOC_STATUS: Record<DocumentStatus, { label: string; tone: Tone }> = {
  valido: { label: 'Válido', tone: 'green' },
  proximo_vencimento: { label: 'Próximo do vencimento', tone: 'amber' },
  renovacao_programada: { label: 'Renovação programada', tone: 'blue' },
  aguardando_emissao: { label: 'Aguardando emissão', tone: 'orange' },
  aguardando_regularizacao: { label: 'Aguardando regularização', tone: 'violet' },
  vencido: { label: 'Vencido', tone: 'red' },
  renovado: { label: 'Renovado', tone: 'green' },
  suspenso: { label: 'Suspenso', tone: 'slate' },
  dispensado: { label: 'Dispensado de renovação', tone: 'slate' },
};

export const TASK_STATUS: Record<TaskStatus, { label: string; tone: Tone }> = {
  pendente: { label: 'Pendente', tone: 'amber' },
  aguardando_condicao: { label: 'Aguardando condição', tone: 'violet' },
  em_andamento: { label: 'Em andamento', tone: 'blue' },
  aguardando_cliente: { label: 'Aguardando cliente', tone: 'orange' },
  aguardando_orgao: { label: 'Aguardando órgão público', tone: 'orange' },
  aguardando_pagamento: { label: 'Aguardando pagamento', tone: 'violet' },
  concluida: { label: 'Concluída', tone: 'green' },
  nao_emitida: { label: 'Não foi possível emitir', tone: 'red' },
  cancelada: { label: 'Cancelada', tone: 'slate' },
};

export const OPEN_TASK_STATUSES: TaskStatus[] = [
  'pendente', 'aguardando_condicao', 'em_andamento', 'aguardando_cliente', 'aguardando_orgao', 'aguardando_pagamento',
];

export const PRIORITY: Record<TaskPriority, { label: string; tone: Tone }> = {
  baixa: { label: 'Baixa', tone: 'slate' },
  media: { label: 'Média', tone: 'blue' },
  alta: { label: 'Alta', tone: 'amber' },
  urgente: { label: 'Urgente', tone: 'red' },
};

export const CONTRACT_LABEL: Record<ContractStatus, string> = {
  ativo: 'Ativo', suspenso: 'Suspenso', encerrado: 'Encerrado',
};

export const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

export const REGIMES = ['Simples Nacional', 'MEI', 'Lucro Presumido', 'Lucro Real', 'Lucro Arbitrado', 'Imune / Isenta'];
export const PORTES = ['MEI', 'Microempresa (ME)', 'Empresa de Pequeno Porte (EPP)', 'Demais'];

export const TABLE_LABEL: Record<string, string> = {
  companies: 'Empresa', company_contacts: 'Contato', company_users: 'Acesso de cliente', documents: 'Documento',
  document_versions: 'Versão de arquivo', renewal_tasks: 'Tarefa', document_categories: 'Categoria',
  document_renewal_rules: 'Regra de renovação', profiles: 'Usuário', role_category_access: 'Permissão por perfil',
  system_settings: 'Configuração', document_requests: 'Solicitação',
  whatsapp_messages: 'Mensagem de WhatsApp', whatsapp_templates: 'Modelo de WhatsApp', document_share_links: 'Link de documento',
};

export const ACTION_LABEL: Record<string, string> = {
  INSERT: 'Criação', UPDATE: 'Alteração', DELETE: 'Exclusão', DOWNLOAD: 'Download', VIEW: 'Visualização',
};

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
  recebida: { label: 'Solicitação recebida', tone: 'blue' },
  documento_disponivel: { label: 'Documento disponível', tone: 'green' },
  em_analise: { label: 'Em análise', tone: 'amber' },
  em_emissao: { label: 'Em emissão', tone: 'blue' },
  aguardando_regularizacao: { label: 'Aguardando regularização', tone: 'violet' },
  aguardando_cliente: { label: 'Aguardando cliente', tone: 'orange' },
  concluida: { label: 'Concluída', tone: 'green' },
  nao_emitida: { label: 'Não foi possível emitir', tone: 'red' },
};
export const CLOSED_REQUEST_STATUSES: RequestStatus[] = ['documento_disponivel', 'concluida', 'nao_emitida'];
export const OPEN_REQUEST_STATUSES: RequestStatus[] = ['recebida', 'em_analise', 'em_emissao', 'aguardando_regularizacao', 'aguardando_cliente'];

/** Situação do documento em linguagem de cliente (sem termos internos). */
export const CLIENT_DOC_STATUS: Record<DocumentStatus, { label: string; tone: Tone }> = {
  valido: { label: 'Válido', tone: 'green' },
  proximo_vencimento: { label: 'Vence em breve', tone: 'amber' },
  renovacao_programada: { label: 'Válido · renovação em andamento', tone: 'blue' },
  aguardando_emissao: { label: 'Vencido · renovação em andamento', tone: 'orange' },
  aguardando_regularizacao: { label: 'Renovação aguardando regularização', tone: 'violet' },
  vencido: { label: 'Vencido', tone: 'red' },
  renovado: { label: 'Renovado', tone: 'green' },
  suspenso: { label: 'Suspenso', tone: 'slate' },
  dispensado: { label: 'Sem renovação', tone: 'slate' },
};

export const WHATSAPP_STATUS: Record<WhatsAppStatus, { label: string; tone: Tone; help: string }> = {
  preparada: { label: 'Preparada (não confirmada)', tone: 'amber', help: 'O WhatsApp Web foi aberto com o texto pronto. O sistema não sabe se a mensagem foi enviada.' },
  confirmada_pelo_usuario: { label: 'Envio confirmado pelo usuário', tone: 'green', help: 'Alguém da equipe declarou que enviou a mensagem. O sistema não verifica entrega nem leitura.' },
  descartada: { label: 'Descartada', tone: 'slate', help: 'A mensagem não foi enviada. O link do documento, se havia, foi cancelado.' },
};

export const TEMPLATE_PURPOSE: Record<TemplatePurpose, string> = {
  documento: 'Envio de documento', solicitacao: 'Solicitação', vencimento: 'Vencimento', livre: 'Livre',
};

/** Variáveis aceitas nos modelos de mensagem. */
export const TEMPLATE_VARS = ['{contato}', '{empresa}', '{documento}', '{validade}', '{protocolo}', '{link}'];
