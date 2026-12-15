export type AppRole = 'admin' | 'contabil' | 'fiscal' | 'legalizacao' | 'atendimento' | 'cliente';
export type CategoryGroup = 'societario' | 'fiscal' | 'municipal' | 'profissional' | 'contabil' | 'outros';
export type RenewalMode = 'antecipada' | 'apos_vencimento' | 'condicional' | 'sem_renovacao';
export type DocumentStatus =
  | 'valido' | 'proximo_vencimento' | 'renovacao_programada' | 'aguardando_emissao'
  | 'aguardando_regularizacao' | 'vencido' | 'renovado' | 'suspenso' | 'dispensado';
export type TaskStatus =
  | 'pendente' | 'aguardando_condicao' | 'em_andamento' | 'aguardando_cliente' | 'aguardando_orgao'
  | 'aguardando_pagamento' | 'concluida' | 'nao_emitida' | 'cancelada';
export type TaskPriority = 'baixa' | 'media' | 'alta' | 'urgente';
export type ContractStatus = 'ativo' | 'suspenso' | 'encerrado';

export interface Profile {
  id: string; full_name: string; email: string; phone: string | null;
  role: AppRole; active: boolean; created_at: string;
}

export interface Socio { nome: string; cpf?: string; qualificacao?: string; participacao?: string }

export interface Company {
  id: string; razao_social: string; nome_fantasia: string | null; cnpj: string;
  inscricao_estadual: string | null; inscricao_municipal: string | null; natureza_juridica: string | null;
  porte: string | null; regime_tributario: string | null; cnae_principal: string | null; cnaes_secundarios: string[];
  cep: string | null; logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null;
  municipio: string | null; uf: string | null; telefone: string | null; whatsapp: string | null; email: string | null;
  responsavel_nome: string | null; responsavel_tecnico: string | null; socios: Socio[];
  internal_owner_id: string | null; contract_status: ContractStatus; service_start_date: string | null;
  internal_notes: string | null; is_demo: boolean; created_at: string; updated_at: string;
}

export interface Contact {
  id: string; company_id: string; name: string; role_title: string | null; phone: string | null;
  whatsapp: string | null; email: string | null; is_primary: boolean; whatsapp_authorized: boolean; notes: string | null;
  whatsapp_consent_at: string | null; whatsapp_consent_source: string | null; whatsapp_consent_by: string | null;
}

export interface Category {
  id: string; name: string; category_group: CategoryGroup; description: string | null;
  requires_expiry: boolean; is_certificate: boolean; is_license: boolean;
  default_issuer: string | null; issuer_portal_url: string | null; sort_order: number; active: boolean; is_system: boolean;
}

export interface RenewalRule {
  id: string; category_id: string; renewal_mode: RenewalMode; lead_days: number; alert_days: number;
  completion_days: number; condition_description: string | null; instructions: string | null;
  default_assignee_id: string | null;
}

export interface DocumentRow {
  id: string; company_id: string; category_id: string; title: string; description: string | null;
  issuer: string | null; document_number: string | null; issue_date: string | null; expiry_date: string | null;
  status: DocumentStatus; status_override: DocumentStatus | null; renewal_mode: RenewalMode;
  lead_days: number | null; alert_days: number | null; renewal_condition: string | null; condition_met: boolean;
  renewal_assignee_id: string | null; current_version_id: string | null; client_visible: boolean; restricted: boolean;
  notes: string | null; created_at: string; updated_at: string; archived_at: string | null;
}

export interface DocumentView extends DocumentRow {
  razao_social: string; nome_fantasia: string | null; cnpj: string;
  category_name: string; category_group: CategoryGroup; is_certificate: boolean; is_license: boolean;
  issuer_portal_url: string | null; effective_lead_days: number; effective_alert_days: number;
  renewal_opens_on: string | null; days_to_expiry: number | null;
  current_file_name: string | null; current_storage_path: string | null; current_mime_type: string | null;
  current_version_number: number | null; version_count: number;
}

export interface DocumentVersion {
  id: string; document_id: string; version_number: number; storage_path: string; file_name: string;
  mime_type: string | null; size_bytes: number | null; issue_date: string | null; expiry_date: string | null;
  document_number: string | null; notes: string | null; is_current: boolean; superseded_at: string | null;
  uploaded_by: string | null; uploaded_at: string;
}

export interface TaskView {
  id: string; document_id: string; company_id: string; origin: 'automatica' | 'manual';
  cycle_expiry_date: string | null; renewal_mode: RenewalMode; status: TaskStatus; priority: TaskPriority;
  assignee_id: string | null; opens_on: string; due_date: string; instructions: string | null;
  result_notes: string | null; resulting_version_id: string | null; completed_at: string | null;
  created_at: string; updated_at: string;
  document_title: string; document_expiry_date: string | null; document_status: DocumentStatus;
  renewal_condition: string | null; condition_met: boolean;
  razao_social: string; cnpj: string; category_name: string; category_group: CategoryGroup;
  issuer_portal_url: string | null; assignee_name: string | null; is_overdue: boolean;
}

export interface TaskEvent {
  id: number; task_id: string; actor_id: string | null; event: string;
  from_status: TaskStatus | null; to_status: TaskStatus | null; note: string | null; created_at: string;
}

export interface Notification {
  id: string; kind: string; title: string; body: string | null; link: string | null;
  read_at: string | null; created_at: string;
}

export interface AuditLog {
  id: number; occurred_at: string; actor_id: string | null; action: string; table_name: string;
  record_id: string | null; company_id: string | null; old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null; context: string | null;
}

export interface DashboardSummary {
  companies_total: number; companies_active: number; documents_total: number; documents_valid: number;
  documents_expiring: number; documents_expired: number; documents_regularization: number;
  tasks_open: number; tasks_overdue: number; tasks_done_30d: number;
  by_status: Partial<Record<DocumentStatus, number>>;
  by_category: { name: string; total: number }[];
  top_pending_companies: { id: string; name: string; total: number }[];
  productivity: { name: string; done: number; open: number }[];
  requests_open: number; requests_unassigned: number; requests_done_30d: number;
  requests_by_week: { week: string; abertas: number; atendidas: number }[];
  last_job: { started_at: string; finished_at: string | null; result: Record<string, unknown> | null; error: string | null } | null;
}

export type RequestStatus =
  | 'recebida' | 'documento_disponivel' | 'em_analise' | 'em_emissao'
  | 'aguardando_regularizacao' | 'aguardando_cliente' | 'concluida' | 'nao_emitida';

export interface DocumentRequest {
  id: string; protocol: string; company_id: string; requested_by: string | null; channel: 'portal' | 'equipe';
  category_id: string | null; other_description: string | null; client_notes: string | null;
  status: RequestStatus; priority: TaskPriority; assignee_id: string | null; document_id: string | null;
  task_id: string | null; due_date: string | null; closed_at: string | null; created_at: string; updated_at: string;
}

export interface RequestView extends DocumentRequest {
  razao_social: string; cnpj: string; document_label: string; category_group: CategoryGroup | null;
  assignee_name: string | null; requester_name: string | null; requester_role: AppRole | null; is_overdue: boolean;
}

export interface RequestMessage {
  id: number; request_id: string; author_id: string | null; kind: 'mensagem' | 'sistema';
  internal: boolean; body: string; created_at: string;
}

export interface PortalCompany {
  id: string; razao_social: string; nome_fantasia: string | null; cnpj: string;
  municipio: string | null; uf: string | null; contract_status: ContractStatus;
}

export interface PortalDocument {
  id: string; title: string; category_name: string; category_group: CategoryGroup; issuer: string | null;
  document_number: string | null; issue_date: string | null; expiry_date: string | null; status: DocumentStatus;
  version_id: string; version_number: number; storage_path: string; file_name: string; mime_type: string | null;
  size_bytes: number | null; updated_at: string;
}

export interface RequestType { id: string; name: string; category_group: CategoryGroup }

// ---------------------------------------------------------------- Fase 4: WhatsApp (manual)
export type WhatsAppStatus = 'preparada' | 'confirmada_pelo_usuario' | 'descartada';
export type TemplatePurpose = 'documento' | 'solicitacao' | 'vencimento' | 'livre';

export interface WhatsAppTemplate {
  id: string; name: string; purpose: TemplatePurpose; body: string; active: boolean; created_at: string; updated_at: string;
}

export interface WhatsAppMessageView {
  id: string; company_id: string; contact_id: string | null; recipient_name: string; phone: string;
  template_id: string | null; body: string; document_id: string | null; version_id: string | null; request_id: string | null;
  status: WhatsAppStatus; prepared_by: string | null; prepared_at: string;
  confirmed_by: string | null; confirmed_at: string | null; discarded_at: string | null; discard_reason: string | null;
  razao_social: string; cnpj: string; document_title: string | null; request_protocol: string | null; template_name: string | null;
  prepared_by_name: string | null; confirmed_by_name: string | null; discarded_by_name: string | null;
  link_id: string | null; link_expires_at: string | null; link_revoked_at: string | null;
  link_access_count: number | null; link_last_access_at: string | null;
}

export interface PreparedWhatsApp { message_id: string; phone: string; body: string; link_id: string | null; expires_at: string | null }
