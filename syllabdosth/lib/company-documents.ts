import 'server-only';
/**
 * Company Documents & Licenses (Admin → Company Documents).
 * Files live in a PRIVATE bucket and are only opened through short signed links. Access is narrower than the
 * rest of the admin panel: an admin needs an active Staff record linked to their login with "Everything" or
 * "Company documents" ticked. Every page, download and action checks it (requireDocumentsAccess).
 */
import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { requireAdmin, type CurrentUser } from './auth';
import { checkDocumentFile, DOC_CATEGORIES, DOC_STATUSES, DOC_TYPES, MAX_DOC_BYTES } from './company-documents-options';
import { isDemo } from './config';
import { newId, table } from './store';
import { createAdminClient } from './supabase/server';

export const DOCS_BUCKET = 'company-documents';
/** Staff "Responsibilities" that open this section. */
export const DOCS_PERMISSIONS = ['all', 'documents'];
export { DOC_CATEGORIES, DOC_STATUSES, DOC_TYPES, MAX_DOC_BYTES, checkDocumentFile };

export type CompanyDocument = {
  id: string; title: string; category: string; document_number: string; issuing_authority: string;
  issued_on: string | null; expires_on: string | null; reminder_days: number; status: string; notes: string;
  current_file_id: string | null; created_by: string | null; created_at: string; updated_at: string;
};
export type CompanyDocumentFile = {
  id: string; document_id: string; version: number; path: string; name: string; mime: string; size_bytes: number;
  uploaded_by: string | null; uploaded_by_name: string; created_at: string;
};
export type DocumentInput = Pick<CompanyDocument, 'title' | 'category' | 'document_number' | 'issuing_authority' | 'issued_on' | 'expires_on' | 'reminder_days' | 'status' | 'notes'>;
export type UploadedFile = { path: string; name: string; mime: string; size: number };

/** The migration has not been run yet: pages show a setup note instead of an error. */
export class DocumentsNotSetUp extends Error {
  constructor() { super('Company Documents is not set up yet: run supabase/migrations/20261202120000_company_documents.sql in Supabase.'); }
}
const missingTable = (e: { code?: string } | null) => !!e && (e.code === 'PGRST205' || e.code === '42P01');
function check(error: { code?: string; message: string } | null) {
  if (missingTable(error)) throw new DocumentsNotSetUp();
  if (error) throw new Error(error.message);
}
const db = () => createAdminClient();

/* ------------------------------------------------------------------ access */
type StaffRow = { user_id: string | null; status: string; permissions: string[] | null };

/** The login a Staff record gives Company Documents access to ('' = none). */
export function documentsGrantee(s: Record<string, unknown> | null | undefined): string {
  if (!s?.user_id || s.status !== 'active' || !Array.isArray(s.permissions)) return '';
  return s.permissions.some((p) => DOCS_PERMISSIONS.includes(String(p))) ? String(s.user_id) : '';
}

async function staffRows(userId?: string): Promise<StaffRow[]> {
  if (isDemo) return table<StaffRow>('staff').filter((s) => !userId || s.user_id === userId);
  let q = db().from('staff').select('user_id, status, permissions');
  if (userId) q = q.eq('user_id', userId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as StaffRow[];
}

export async function hasDocumentsAccess(user: CurrentUser | null): Promise<boolean> {
  if (!user || user.profile.role !== 'admin') return false;
  return (await staffRows(user.id)).some((s) => documentsGrantee(s as Record<string, unknown>) === user.id);
}

/**
 * Who may give or take away access in Admin → Staff: people who have it. While nobody has it yet, any admin
 * may give it, so the section can never be locked for good.
 */
export async function canChangeDocumentsAccess(user: CurrentUser): Promise<boolean> {
  if (await hasDocumentsAccess(user)) return true;
  return !(await staffRows()).some((s) => documentsGrantee(s as Record<string, unknown>));
}

/** Every Company Documents page, route and action starts here. Others get "not found". */
export async function requireDocumentsAccess(next = '/admin/documents'): Promise<CurrentUser> {
  const user = await requireAdmin(next);
  if (!(await hasDocumentsAccess(user))) notFound();
  return user;
}

/* ------------------------------------------------------------------ expiry */
/** Today in India (yyyy-mm-dd). */
export const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

export type Expiry = { state: 'expired' | 'soon' | 'ok'; days: number } | null;
export function expiryOf(d: Pick<CompanyDocument, 'expires_on' | 'reminder_days' | 'status'>, today = todayIST()): Expiry {
  if (!d.expires_on || d.status === 'archived') return null;
  const days = dayDiff(today, d.expires_on);
  return { state: days < 0 ? 'expired' : days <= d.reminder_days ? 'soon' : 'ok', days };
}

/* ------------------------------------------------------------------ records */
export async function listDocuments(): Promise<CompanyDocument[]> {
  if (isDemo) return [...table<CompanyDocument>('company_documents')].sort((a, b) => a.title.localeCompare(b.title));
  const { data, error } = await db().from('company_documents').select('*').order('title');
  check(error);
  return (data ?? []) as CompanyDocument[];
}

export async function getDocument(id: string): Promise<CompanyDocument | null> {
  if (isDemo) return table<CompanyDocument>('company_documents').find((d) => d.id === id) ?? null;
  const { data, error } = await db().from('company_documents').select('*').eq('id', id).maybeSingle();
  check(error);
  return (data as CompanyDocument | null) ?? null;
}

export async function listFiles(documentId?: string): Promise<CompanyDocumentFile[]> {
  if (isDemo) return table<CompanyDocumentFile>('company_document_files').filter((f) => !documentId || f.document_id === documentId).sort((a, b) => b.version - a.version);
  let q = db().from('company_document_files').select('*').order('version', { ascending: false });
  if (documentId) q = q.eq('document_id', documentId);
  const { data, error } = await q;
  check(error);
  return (data ?? []) as CompanyDocumentFile[];
}

export async function getFile(documentId: string, fileId: string): Promise<CompanyDocumentFile | null> {
  return (await listFiles(documentId)).find((f) => f.id === fileId) ?? null;
}

/** Expiring or expired documents, for the admin bell (0 until the migration is run). */
export async function countExpiringDocuments(): Promise<number> {
  try {
    const today = todayIST();
    return (await listDocuments()).filter((d) => { const e = expiryOf(d, today); return e && e.state !== 'ok'; }).length;
  } catch { return 0; }
}

export async function createDocument(values: DocumentInput, file: UploadedFile, by: CurrentUser): Promise<CompanyDocument> {
  const now = new Date().toISOString();
  if (isDemo) {
    const doc: CompanyDocument = { ...values, id: newId('doc'), current_file_id: null, created_by: null, created_at: now, updated_at: now };
    table<CompanyDocument>('company_documents').unshift(doc);
    doc.current_file_id = (await insertFile(doc.id, 1, file, by)).id;
    return doc;
  }
  const { data, error } = await db().from('company_documents').insert({ ...values, created_by: by.id }).select('*').single();
  check(error);
  const doc = data as CompanyDocument;
  try {
    const f = await insertFile(doc.id, 1, file, by);
    await setCurrentFile(doc.id, f.id);
    doc.current_file_id = f.id;
  } catch (e) {
    await db().from('company_documents').delete().eq('id', doc.id);
    throw e;
  }
  return doc;
}

export async function updateDocument(id: string, values: DocumentInput) {
  const patch = { ...values, updated_at: new Date().toISOString() };
  if (isDemo) { const d = table<CompanyDocument>('company_documents').find((x) => x.id === id); if (d) Object.assign(d, patch); return; }
  const { error } = await db().from('company_documents').update(patch).eq('id', id);
  check(error);
}

/** A new file for an existing document (renewed licence etc.). Older versions are kept. */
export async function addVersion(documentId: string, file: UploadedFile, by: CurrentUser): Promise<CompanyDocumentFile> {
  const latest = (await listFiles(documentId))[0]?.version ?? 0;
  const f = await insertFile(documentId, latest + 1, file, by);
  await setCurrentFile(documentId, f.id);
  return f;
}

async function insertFile(documentId: string, version: number, file: UploadedFile, by: CurrentUser): Promise<CompanyDocumentFile> {
  const row = { document_id: documentId, version, path: file.path, name: file.name, mime: file.mime, size_bytes: file.size, uploaded_by: isDemo ? null : by.id, uploaded_by_name: by.profile.full_name || by.email || 'Admin' };
  if (isDemo) {
    const f: CompanyDocumentFile = { ...row, id: newId('dv'), created_at: new Date().toISOString() };
    table<CompanyDocumentFile>('company_document_files').unshift(f);
    return f;
  }
  const { data, error } = await db().from('company_document_files').insert(row).select('*').single();
  check(error);
  return data as CompanyDocumentFile;
}

async function setCurrentFile(documentId: string, fileId: string) {
  const patch = { current_file_id: fileId, updated_at: new Date().toISOString() };
  if (isDemo) { const d = table<CompanyDocument>('company_documents').find((x) => x.id === documentId); if (d) Object.assign(d, patch); return; }
  const { error } = await db().from('company_documents').update(patch).eq('id', documentId);
  check(error);
}

/** Deletes the document, every version's record and every stored file. */
export async function deleteDocument(id: string) {
  const files = await listFiles(id);
  if (isDemo) {
    const docs = table<CompanyDocument>('company_documents');
    const i = docs.findIndex((d) => d.id === id);
    if (i >= 0) docs.splice(i, 1);
    const fs = table<CompanyDocumentFile>('company_document_files');
    for (const f of files) { fs.splice(fs.indexOf(f), 1); demoBlobs().delete(f.path); }
    return;
  }
  if (files.length) {
    const { error } = await db().storage.from(DOCS_BUCKET).remove(files.map((f) => f.path));
    if (error) throw new Error(`Could not delete the files: ${error.message}`);
  }
  const { error } = await db().from('company_documents').delete().eq('id', id);
  check(error);
}

/* ------------------------------------------------------------------ files */
const PATH_RE = /^\d{4}-\d{2}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/;

/** Demo mode has no storage: files are kept in memory until the server restarts. */
const demoBlobs = () => {
  const g = globalThis as unknown as { __sdDocBlobs?: Map<string, { mime: string; data: Buffer }> };
  return (g.__sdDocBlobs ??= new Map());
};

/**
 * Step 1 of an upload: a one-time signed upload link for a new path chosen here. The browser sends the file
 * straight to Supabase (up to 20 MB, more than a server action accepts), then step 2 (verifyUpload) checks it.
 */
export async function createUploadSlot(mime: string, size: number): Promise<{ path: string; url: string | null }> {
  const err = checkDocumentFile(mime, size);
  if (err) throw new Error(err);
  const path = `${todayIST().slice(0, 7)}/${randomUUID()}.${DOC_TYPES[mime]}`;
  if (isDemo) return { path, url: null };
  const bucket = db().storage.from(DOCS_BUCKET);
  let res = await bucket.createSignedUploadUrl(path);
  if (res.error && /bucket not found|not found/i.test(res.error.message)) {
    await db().storage.createBucket(DOCS_BUCKET, { public: false, fileSizeLimit: MAX_DOC_BYTES, allowedMimeTypes: Object.keys(DOC_TYPES) });
    res = await bucket.createSignedUploadUrl(path);
  }
  if (res.error) throw new Error(`Upload could not start: ${res.error.message}`);
  return { path, url: res.data.signedUrl };
}

export async function demoStoreFile(path: string, file: File) {
  if (!isDemo || !PATH_RE.test(path)) throw new Error('Not available.');
  const err = checkDocumentFile(file.type, file.size);
  if (err) throw new Error(err);
  demoBlobs().set(path, { mime: file.type, data: Buffer.from(await file.arrayBuffer()) });
}

/** Step 2: the file really is in the bucket, at a path we issued, with the type and size the browser said. */
export async function verifyUpload(f: UploadedFile): Promise<string | null> {
  if (!PATH_RE.test(f.path)) return 'Upload the file again.';
  const err = checkDocumentFile(f.mime, f.size);
  if (err) return err;
  if (DOC_TYPES[f.mime] !== f.path.split('.').pop()) return 'Upload the file again.';
  if ((await listFiles()).some((x) => x.path === f.path)) return 'Upload the file again.';
  if (isDemo) {
    const b = demoBlobs().get(f.path);
    return b && b.mime === f.mime && b.data.length === f.size ? null : 'The upload did not finish. Try again.';
  }
  const { data, error } = await db().storage.from(DOCS_BUCKET).info(f.path);
  if (error || !data) return 'The upload did not finish. Try again.';
  if (Number(data.size) !== f.size || data.contentType !== f.mime) {
    await discardUpload(f.path);
    return 'The uploaded file did not match. Try again.';
  }
  return null;
}

/** Removes an uploaded file that never got a record (form error, failed check). */
export async function discardUpload(path: string) {
  if (!PATH_RE.test(path) || (await listFiles()).some((x) => x.path === path)) return;
  if (isDemo) { demoBlobs().delete(path); return; }
  await db().storage.from(DOCS_BUCKET).remove([path]);
}

/** A 60-second link to one stored file (inline view, or a download with the original file name). */
export async function signedFileUrl(f: CompanyDocumentFile, download: boolean): Promise<string> {
  const { data, error } = await db().storage.from(DOCS_BUCKET).createSignedUrl(f.path, 60, { download: download ? f.name : false });
  if (error || !data) throw new Error(error?.message ?? 'Could not open the file');
  return data.signedUrl;
}

export function demoFile(path: string) {
  return isDemo ? demoBlobs().get(path) ?? null : null;
}
