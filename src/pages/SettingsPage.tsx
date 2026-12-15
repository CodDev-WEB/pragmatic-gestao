import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Tabs, Textarea } from '@/components/ui';
import { useCategories, useRules, useStaff } from '@/lib/queries';
import { GROUP_LABEL, MODE_HELP, MODE_LABEL, ROLE_LABEL, TEMPLATE_PURPOSE, TEMPLATE_VARS } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';
import type { AppRole, Category, CategoryGroup, RenewalMode, RenewalRule, TemplatePurpose, WhatsAppTemplate } from '@/lib/types';

type Tab = 'categorias' | 'permissoes' | 'whatsapp' | 'sistema';

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>('categorias');
  return (
    <>
      <PageHeader title="Configurações" subtitle="Categorias, regras de renovação, permissões por perfil e parâmetros do sistema" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'categorias', label: 'Categorias e regras de renovação' },
        { id: 'permissoes', label: 'Permissões por perfil' },
        { id: 'whatsapp', label: 'Modelos de WhatsApp' },
        { id: 'sistema', label: 'Sistema e rotinas' },
      ]} />
      <div className="mt-6">
        {tab === 'categorias' && <CategoriesTab />}
        {tab === 'permissoes' && <PermissionsTab />}
        {tab === 'whatsapp' && <TemplatesTab />}
        {tab === 'sistema' && <SystemTab />}
      </div>
    </>
  );
}

function CategoriesTab() {
  const categories = useCategories();
  const rules = useRules();
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  if (categories.isLoading || rules.isLoading) return <Spinner />;
  if (categories.error) return <ErrorBox error={categories.error} />;
  const ruleOf = (id: string) => rules.data?.find((r) => r.category_id === id);
  return (
    <Card title="Categorias de documentos" actions={<Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Nova categoria</Button>}>
      <p className="mb-4 text-xs text-slate-500">A regra da categoria é o padrão. Cada documento pode ter antecedência, alerta e modalidade próprios.</p>
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr><th className="px-5 py-2.5">Categoria</th><th className="px-3 py-2.5">Grupo</th><th className="px-3 py-2.5">Regra padrão</th><th className="px-3 py-2.5">Antecedência</th><th className="px-3 py-2.5">Alerta</th><th className="px-5 py-2.5"></th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {categories.data!.map((c) => {
              const r = ruleOf(c.id);
              return (
                <tr key={c.id} className={c.active ? '' : 'opacity-50'}>
                  <td className="px-5 py-2.5">
                    <p className="font-medium text-slate-800">{c.name}</p>
                    <p className="flex gap-1 text-xs text-slate-500">
                      {c.requires_expiry && <span>exige validade</span>}{c.is_certificate && <Badge tone="blue">certidão</Badge>}{c.is_license && <Badge tone="violet">licença</Badge>}{!c.active && <Badge>inativa</Badge>}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">{GROUP_LABEL[c.category_group]}</td>
                  <td className="px-3 py-2.5 text-slate-600">{r ? MODE_LABEL[r.renewal_mode] : '—'}</td>
                  <td className="px-3 py-2.5 text-slate-600">{r?.lead_days ?? '—'} dias</td>
                  <td className="px-3 py-2.5 text-slate-600">{r?.alert_days ?? '—'} dias</td>
                  <td className="px-5 py-2.5 text-right"><Button variant="ghost" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /> Editar</Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing && <CategoryModal category={editing === 'new' ? null : editing} rule={editing === 'new' ? undefined : ruleOf(editing.id)} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function CategoryModal({ category, rule, onClose }: { category: Category | null; rule?: RenewalRule; onClose: () => void }) {
  const qc = useQueryClient();
  const staff = useStaff();
  const [c, setC] = useState({
    name: category?.name ?? '', category_group: category?.category_group ?? 'outros' as CategoryGroup,
    description: category?.description ?? '', requires_expiry: category?.requires_expiry ?? false,
    is_certificate: category?.is_certificate ?? false, is_license: category?.is_license ?? false,
    default_issuer: category?.default_issuer ?? '', issuer_portal_url: category?.issuer_portal_url ?? '',
    sort_order: category?.sort_order ?? 100, active: category?.active ?? true,
  });
  const [r, setR] = useState({
    renewal_mode: rule?.renewal_mode ?? 'sem_renovacao' as RenewalMode, lead_days: rule?.lead_days ?? 7, alert_days: rule?.alert_days ?? 30,
    completion_days: rule?.completion_days ?? 3, condition_description: rule?.condition_description ?? '', instructions: rule?.instructions ?? '',
    default_assignee_id: rule?.default_assignee_id ?? '',
  });
  const save = useMutation({
    mutationFn: async () => {
      if (c.name.trim().length < 2) throw new Error('Informe o nome da categoria.');
      if (c.issuer_portal_url && !/^https:\/\//.test(c.issuer_portal_url)) throw new Error('O endereço do portal deve começar com https://');
      const cat = { ...c, name: c.name.trim(), description: c.description || null, default_issuer: c.default_issuer || null, issuer_portal_url: c.issuer_portal_url || null };
      let id = category?.id;
      if (id) unwrap(await supabase.from('document_categories').update(cat).eq('id', id));
      else id = (unwrap(await supabase.from('document_categories').insert(cat).select('id').single()) as { id: string }).id;
      const rulePayload = { ...r, category_id: id, condition_description: r.condition_description || null, instructions: r.instructions || null, default_assignee_id: r.default_assignee_id || null };
      unwrap(await supabase.from('document_renewal_rules').upsert(rulePayload, { onConflict: 'category_id' }));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['categories'] }); qc.invalidateQueries({ queryKey: ['rules'] }); onClose(); },
  });
  const num = (v: string) => Math.max(0, Math.min(365, Number(v.replace(/\D/g, '') || 0)));
  return (
    <Modal open onClose={onClose} size="lg" title={category ? `Editar ${category.name}` : 'Nova categoria'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="space-y-5">
        {save.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{(save.error as Error).message}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome" required><Input value={c.name} disabled={category?.is_system} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
          <Field label="Grupo" hint="Define quais perfis podem ver e editar.">
            <Select value={c.category_group} onChange={(e) => setC({ ...c, category_group: e.target.value as CategoryGroup })}>
              {Object.entries(GROUP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Órgão emissor padrão"><Input value={c.default_issuer} onChange={(e) => setC({ ...c, default_issuer: e.target.value })} /></Field>
          <Field label="Portal oficial (https://)"><Input value={c.issuer_portal_url} onChange={(e) => setC({ ...c, issuer_portal_url: e.target.value })} /></Field>
          <Field label="Descrição" className="sm:col-span-2"><Textarea rows={2} value={c.description} onChange={(e) => setC({ ...c, description: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={c.requires_expiry} onChange={(e) => setC({ ...c, requires_expiry: e.target.checked })} /> Exige data de vencimento</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={c.is_certificate} onChange={(e) => setC({ ...c, is_certificate: e.target.checked })} /> É certidão</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={c.is_license} onChange={(e) => setC({ ...c, is_license: e.target.checked })} /> É licença/alvará</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={c.active} onChange={(e) => setC({ ...c, active: e.target.checked })} /> Ativa</label>
          </div>
        </div>
        <fieldset className="rounded-md border border-slate-200 p-4">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Regra de renovação padrão</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Modalidade" className="sm:col-span-3" hint={MODE_HELP[r.renewal_mode]}>
              <Select value={r.renewal_mode} onChange={(e) => setR({ ...r, renewal_mode: e.target.value as RenewalMode })}>
                {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Antecedência da tarefa (dias)"><Input inputMode="numeric" value={r.lead_days} onChange={(e) => setR({ ...r, lead_days: num(e.target.value) })} /></Field>
            <Field label="Antecedência do alerta (dias)"><Input inputMode="numeric" value={r.alert_days} onChange={(e) => setR({ ...r, alert_days: num(e.target.value) })} /></Field>
            <Field label="Prazo após vencimento (dias)" hint="Modalidade B"><Input inputMode="numeric" value={r.completion_days} onChange={(e) => setR({ ...r, completion_days: Math.min(90, num(e.target.value)) })} /></Field>
            <Field label="Responsável padrão" className="sm:col-span-3">
              <Select value={r.default_assignee_id} onChange={(e) => setR({ ...r, default_assignee_id: e.target.value })}>
                <option value="">Responsável pela empresa</option>
                {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </Select>
            </Field>
            {r.renewal_mode === 'condicional' && (
              <Field label="Condição padrão" className="sm:col-span-3"><Input value={r.condition_description} onChange={(e) => setR({ ...r, condition_description: e.target.value })} /></Field>
            )}
            <Field label="Instruções para a equipe" className="sm:col-span-3"><Textarea rows={2} value={r.instructions} onChange={(e) => setR({ ...r, instructions: e.target.value })} /></Field>
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}

const GROUPS: CategoryGroup[] = ['societario', 'fiscal', 'municipal', 'profissional', 'contabil', 'outros'];
const STAFF_ROLES: AppRole[] = ['contabil', 'fiscal', 'legalizacao', 'atendimento'];

function PermissionsTab() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['role-access'],
    queryFn: async () => unwrap(await supabase.from('role_category_access').select('*')) as { role: AppRole; category_group: CategoryGroup; can_read: boolean; can_write: boolean }[],
  });
  const save = useMutation({
    mutationFn: async (row: { role: AppRole; category_group: CategoryGroup; can_read: boolean; can_write: boolean }) =>
      unwrap(await supabase.from('role_category_access').upsert(row, { onConflict: 'role,category_group' })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['role-access'] }),
  });
  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const get = (role: AppRole, g: CategoryGroup) => data!.find((r) => r.role === role && r.category_group === g);
  return (
    <Card title="Acesso por perfil e grupo de documentos">
      <p className="mb-4 text-xs text-slate-500">Administradores têm acesso total. Estas regras são aplicadas no banco de dados (RLS) e valem também para arquivos.</p>
      {save.error && <div className="mb-3"><ErrorBox error={save.error} /></div>}
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr><th className="px-5 py-2.5">Perfil</th>{GROUPS.map((g) => <th key={g} className="px-3 py-2.5 text-center">{GROUP_LABEL[g]}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {STAFF_ROLES.map((role) => (
              <tr key={role}>
                <td className="px-5 py-3 font-medium">{ROLE_LABEL[role]}</td>
                {GROUPS.map((g) => {
                  const r = get(role, g);
                  const value = r?.can_write ? 'write' : r?.can_read ? 'read' : 'none';
                  return (
                    <td key={g} className="px-3 py-3 text-center">
                      <select className="rounded-md border border-slate-200 px-1.5 py-1 text-xs" value={value}
                        onChange={(e) => save.mutate({ role, category_group: g, can_read: e.target.value !== 'none', can_write: e.target.value === 'write' })}>
                        <option value="none">Sem acesso</option><option value="read">Consulta</option><option value="write">Edição</option>
                      </select>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function SystemTab() {
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: ['settings-raw'],
    queryFn: async () => unwrap(await supabase.from('system_settings').select('*').order('key')) as { key: string; value: unknown; description: string | null; updated_at: string }[],
  });
  const runs = useQuery({
    queryKey: ['job-runs'],
    queryFn: async () => unwrap(await supabase.from('job_runs').select('*').eq('job', 'renewal_check').order('started_at', { ascending: false }).limit(15)) as { id: number; started_at: string; finished_at: string | null; triggered_by: string | null; result: Record<string, unknown> | null; error: string | null }[],
  });
  const save = useMutation({
    mutationFn: async ({ key, value }: { key: string; value: unknown }) => unwrap(await supabase.from('system_settings').update({ value }).eq('key', key)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings-raw'] }); qc.invalidateQueries({ queryKey: ['settings'] }); },
  });
  const run = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('run_daily_renewal_check')),
    onSuccess: () => qc.invalidateQueries(),
  });
  const get = (k: string) => settings.data?.find((s) => s.key === k)?.value;

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Parâmetros">
        {settings.isLoading ? <Spinner /> : settings.error ? <ErrorBox error={settings.error} /> : (
          <div className="space-y-4">
            {save.error && <ErrorBox error={save.error} />}
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Permitir upload de arquivos ZIP</span>
              <input type="checkbox" checked={get('allow_zip') === true} onChange={(e) => save.mutate({ key: 'allow_zip', value: e.target.checked })} />
            </label>
            <Field label="Tamanho máximo de arquivo (MB)" hint="O limite físico do armazenamento é 25 MB.">
              <Input inputMode="numeric" defaultValue={String(get('max_file_mb') ?? 25)}
                onBlur={(e) => { const n = Math.max(1, Math.min(25, Number(e.target.value) || 25)); save.mutate({ key: 'max_file_mb', value: n }); }} />
            </Field>
            <Field label="Validade do link de documento enviado por WhatsApp (horas)" hint="De 1 a 72. Padrão: 24 horas.">
              <Input inputMode="numeric" defaultValue={String(get('whatsapp_link_hours') ?? 24)}
                onBlur={(e) => { const n = Math.max(1, Math.min(72, Number(e.target.value) || 24)); e.target.value = String(n); save.mutate({ key: 'whatsapp_link_hours', value: n }); }} />
            </Field>
            <Field label="Retenção documental mínima (anos)">
              <Input inputMode="numeric" defaultValue={String(get('retention_years') ?? 10)}
                onBlur={(e) => save.mutate({ key: 'retention_years', value: Math.max(1, Number(e.target.value) || 10) })} />
            </Field>
            <label className="flex items-center justify-between gap-3 text-sm text-slate-500">
              <span>Notificações por e-mail <Badge>Fase futura</Badge></span>
              <input type="checkbox" disabled checked={get('email_notifications') === true} readOnly />
            </label>
          </div>
        )}
      </Card>
      <Card title="Rotina diária de vencimentos" actions={<Button variant="secondary" loading={run.isPending} onClick={() => run.mutate()}>Executar agora</Button>}>
        <p className="mb-3 text-xs text-slate-500">Executada automaticamente no servidor todos os dias às 06:00 (horário de Brasília), mesmo sem usuários conectados. É idempotente: não cria tarefas duplicadas.</p>
        {run.error && <ErrorBox error={run.error} />}
        {runs.isLoading ? <Spinner /> : !runs.data?.length ? <p className="text-sm text-slate-500">Nenhuma execução registrada.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {runs.data.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <span>{formatDateTime(r.started_at)} <span className="text-xs text-slate-500">· {r.triggered_by ? 'manual' : 'agendada'}</span></span>
                <span className="text-xs text-slate-600">
                  {r.error ? <span className="text-red-600">{r.error}</span> : r.result ? `${r.result.tasks_created} tarefa(s) · ${r.result.notifications} aviso(s)` : 'em execução'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <AutomationsCard get={get} save={(key, value) => save.mutate({ key, value })} />
    </div>
  );
}

function AutomationsCard({ get, save }: { get: (k: string) => unknown; save: (key: string, value: unknown) => void }) {
  const qc = useQueryClient();
  const runs = useQuery({
    queryKey: ['job-runs', 'automations'],
    queryFn: async () => unwrap(await supabase.from('job_runs').select('*').eq('job', 'automations').order('started_at', { ascending: false }).limit(10)) as
      { id: number; started_at: string; triggered_by: string | null; result: { stalled_request_notifications?: number; whatsapp_pending_notifications?: number } | null; error: string | null }[],
  });
  const run = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('run_complementary_automations')),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['job-runs', 'automations'] }); qc.invalidateQueries({ queryKey: ['notifications'] }); },
  });
  return (
    <Card title="Automações complementares" className="xl:col-span-2"
      actions={<Button variant="secondary" loading={run.isPending} onClick={() => run.mutate()}>Executar agora</Button>}>
      <p className="mb-3 text-xs text-slate-500">
        Executadas todos os dias às 06:15 (horário de Brasília). Geram apenas avisos internos no sino de notificações, sem e-mail nem WhatsApp, e não repetem o mesmo aviso.
      </p>
      {run.error && <ErrorBox error={run.error} />}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="flex items-start justify-between gap-3 text-sm">
            <span>Avisar sobre solicitações paradas<span className="block text-xs text-slate-500">Para o responsável ou, sem responsável, para a equipe de atendimento.</span></span>
            <input type="checkbox" checked={get('automation_stalled_requests') === true} onChange={(e) => save('automation_stalled_requests', e.target.checked)} />
          </label>
          <Field label="Considerar parada após (dias sem mensagem ou alteração)" hint="De 1 a 60.">
            <Input inputMode="numeric" defaultValue={String(get('automation_stalled_request_days') ?? 5)}
              onBlur={(e) => { const n = Math.max(1, Math.min(60, Number(e.target.value) || 5)); e.target.value = String(n); save('automation_stalled_request_days', n); }} />
          </Field>
          <label className="flex items-start justify-between gap-3 text-sm">
            <span>Lembrar WhatsApp sem confirmação<span className="block text-xs text-slate-500">Para quem preparou a mensagem, após 24 horas.</span></span>
            <input type="checkbox" checked={get('automation_whatsapp_pending') === true} onChange={(e) => save('automation_whatsapp_pending', e.target.checked)} />
          </label>
          <p className="text-xs text-slate-500">Resumo semanal por e-mail: depende da integração de e-mail, ainda não disponível.</p>
        </div>
        <div>
          {runs.isLoading ? <Spinner /> : !runs.data?.length ? <p className="text-sm text-slate-500">Nenhuma execução registrada.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {runs.data.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                  <span>{formatDateTime(r.started_at)} <span className="text-xs text-slate-500">· {r.triggered_by ? 'manual' : 'agendada'}</span></span>
                  <span className="text-xs text-slate-600">{r.error ? <span className="text-red-600">{r.error}</span> : r.result
                    ? `${r.result.stalled_request_notifications ?? 0} aviso(s) de parada · ${r.result.whatsapp_pending_notifications ?? 0} lembrete(s) de WhatsApp` : 'em execução'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}

function TemplatesTab() {
  const [editing, setEditing] = useState<WhatsAppTemplate | 'new' | null>(null);
  const templates = useQuery({
    queryKey: ['whatsapp-templates-all'],
    queryFn: async () => unwrap(await supabase.from('whatsapp_templates').select('*').order('name')) as WhatsAppTemplate[],
  });
  return (
    <Card title="Modelos de mensagem" actions={<Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Novo modelo</Button>}>
      <p className="mb-4 text-xs text-slate-500">
        Variáveis disponíveis: {TEMPLATE_VARS.join(' ')}. O texto {'{link}'} vira o link do documento, que vale pelo prazo configurado em "Sistema e rotinas".
      </p>
      {templates.isLoading ? <Spinner /> : templates.error ? <ErrorBox error={templates.error} /> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {templates.data!.map((t) => (
            <li key={t.id} className={`rounded-md border border-slate-200 p-4 ${t.active ? '' : 'opacity-60'}`}>
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-medium text-slate-800">{t.name}</p><p className="text-xs text-slate-500">{TEMPLATE_PURPOSE[t.purpose]}{!t.active && ' · inativo'}</p></div>
                <Button variant="ghost" onClick={() => setEditing(t)}><Pencil className="h-4 w-4" /> Editar</Button>
              </div>
              <p className="mt-2 whitespace-pre-wrap rounded-lg bg-emerald-50/60 p-3 text-xs text-slate-700">{t.body}</p>
            </li>
          ))}
        </ul>
      )}
      {editing && <TemplateModal template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function TemplateModal({ template, onClose }: { template: WhatsAppTemplate | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: template?.name ?? '', purpose: template?.purpose ?? 'livre' as TemplatePurpose, body: template?.body ?? '', active: template?.active ?? true });
  const unknownVars = (f.body.match(/\{[^}]*\}/g) ?? []).filter((v) => !TEMPLATE_VARS.includes(v));
  const save = useMutation({
    mutationFn: async () => {
      const payload = { ...f, name: f.name.trim(), body: f.body.trim() };
      if (template) unwrap(await supabase.from('whatsapp_templates').update(payload).eq('id', template.id));
      else unwrap(await supabase.from('whatsapp_templates').insert(payload));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['whatsapp-templates-all'] }); qc.invalidateQueries({ queryKey: ['whatsapp-templates'] }); onClose(); },
  });
  const invalid = f.name.trim().length < 2 || !f.body.trim() || unknownVars.length > 0;
  return (
    <Modal open onClose={onClose} title={template ? 'Editar modelo' : 'Novo modelo'} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button disabled={invalid} loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {save.error && <div className="sm:col-span-2"><ErrorBox error={save.error} /></div>}
        <Field label="Nome" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Uso">
          <Select value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value as TemplatePurpose })}>
            {(Object.keys(TEMPLATE_PURPOSE) as TemplatePurpose[]).map((p) => <option key={p} value={p}>{TEMPLATE_PURPOSE[p]}</option>)}
          </Select>
        </Field>
        <Field label="Texto" required className="sm:col-span-2" error={unknownVars.length ? `Variável desconhecida: ${unknownVars.join(', ')}` : undefined}
          hint={`Use ${TEMPLATE_VARS.join(' ')}. *negrito* funciona no WhatsApp.`}>
          <Textarea rows={8} maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Ativo</label>
      </div>
    </Modal>
  );
}
