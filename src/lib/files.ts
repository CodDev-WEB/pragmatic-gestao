import { supabase, unwrap } from './supabase';

export const BUCKET = 'documents';
export const BASE_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'xml', 'jpg', 'jpeg', 'png'];

export function fileExtension(name: string) {
  const m = /\.([A-Za-z0-9]+)$/.exec(name);
  return m ? m[1].toLowerCase() : '';
}

export function validateFile(file: File, opts: { allowZip: boolean; maxMb: number; extensions?: string[] }) {
  const ext = fileExtension(file.name);
  const allowed = [...(opts.extensions ?? BASE_EXTENSIONS), ...(opts.allowZip ? ['zip'] : [])];
  if (!allowed.includes(ext)) return `Formato .${ext || '?'} não permitido. Aceitos: ${allowed.join(', ')}.`;
  if (file.size > opts.maxMb * 1024 * 1024) return `Arquivo maior que ${opts.maxMb} MB.`;
  if (file.size === 0) return 'Arquivo vazio.';
  return null;
}

/** Envia o arquivo para o bucket privado: <empresa>/<documento>/<uuid>.<ext>. Nunca sobrescreve. */
export async function uploadDocumentFile(companyId: string, documentId: string, file: File) {
  const ext = fileExtension(file.name);
  const path = `${companyId}/${documentId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    upsert: false, contentType: file.type || undefined, cacheControl: '3600',
  });
  if (error) throw new Error(`Falha no upload: ${error.message}`);
  return path;
}

export interface NewVersionInput {
  documentId: string; storagePath: string; file: File;
  issueDate: string | null; expiryDate: string | null; documentNumber?: string | null; notes?: string | null; taskId?: string | null;
}

export async function registerVersion(input: NewVersionInput) {
  return unwrap(await supabase.rpc('add_document_version', {
    p_document_id: input.documentId,
    p_storage_path: input.storagePath,
    p_file_name: input.file.name,
    p_mime_type: input.file.type || null,
    p_size_bytes: input.file.size,
    p_issue_date: input.issueDate || null,
    p_expiry_date: input.expiryDate || null,
    p_document_number: input.documentNumber || null,
    p_notes: input.notes || null,
    p_task_id: input.taskId || null,
  })) as string;
}

/** Gera URL assinada temporária (60 s), registrando o acesso na auditoria. */
export async function openVersion(versionId: string, storagePath: string, fileName: string, mode: 'VIEW' | 'DOWNLOAD') {
  await supabase.rpc('log_file_access', { p_version_id: versionId, p_action: mode });
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 60, {
    download: mode === 'DOWNLOAD' ? fileName : undefined,
  });
  if (error || !data) throw new Error('Não foi possível gerar o link do arquivo. Verifique sua permissão.');
  window.open(data.signedUrl, '_blank', 'noopener');
}
