'use server';
/** Company Documents & Licenses actions. Every action starts with requireDocumentsAccess(). */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ActionState } from '@/lib/action-state';
import { logActivity } from '@/lib/admin/crud';
import type { CurrentUser } from '@/lib/auth';
import {
  addVersion, createDocument, createUploadSlot, deleteDocument, demoStoreFile, discardUpload, DOC_CATEGORIES, DOC_STATUSES,
  DocumentsNotSetUp, getDocument, requireDocumentsAccess, updateDocument, verifyUpload, type DocumentInput, type UploadedFile,
} from '@/lib/company-documents';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const actorOf = (u: CurrentUser) => ({ id: u.id, name: u.profile.full_name || u.email || 'Admin' });
const ENTITY = 'Company documents';
const errorText = (e: unknown, fallback: string) => (e instanceof DocumentsNotSetUp || e instanceof Error ? e.message : fallback);

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date').or(z.literal('')).transform((v) => v || null);
const schema = z.object({
  title: z.string().min(1, 'Add a title').max(200),
  category: z.enum(DOC_CATEGORIES.map((c) => c.value) as [string, ...string[]], { message: 'Choose a category' }),
  document_number: z.string().max(120),
  issuing_authority: z.string().max(200),
  issued_on: date,
  expires_on: date,
  reminder_days: z.coerce.number().int().min(0, 'Reminder: 0–365 days').max(365, 'Reminder: 0–365 days'),
  status: z.enum(DOC_STATUSES.map((c) => c.value) as [string, ...string[]], { message: 'Choose a status' }),
  notes: z.string().max(4000),
}).refine((v) => !v.issued_on || !v.expires_on || v.issued_on <= v.expires_on, { message: 'The expiry date must be on or after the issue date.' });

function readValues(fd: FormData): { values?: DocumentInput; error?: string } {
  const p = schema.safeParse({
    title: s(fd, 'title'), category: s(fd, 'category'), document_number: s(fd, 'document_number'), issuing_authority: s(fd, 'issuing_authority'),
    issued_on: s(fd, 'issued_on'), expires_on: s(fd, 'expires_on'), reminder_days: s(fd, 'reminder_days') || '30', status: s(fd, 'status'), notes: s(fd, 'notes'),
  });
  return p.success ? { values: p.data as DocumentInput } : { error: p.error.issues[0]?.message ?? 'Check the form' };
}

const readFile = (fd: FormData): UploadedFile => ({ path: s(fd, 'file_path'), name: s(fd, 'file_name').slice(0, 160) || 'document', mime: s(fd, 'file_type'), size: Number(s(fd, 'file_size')) || 0 });

/* ------------------------------------------------------------------ uploads */
export type UploadSlot = { error?: string; path?: string; url?: string | null };

/** Step 1: where the browser should send the file. */
export async function startDocumentUpload(file: { type: string; size: number }): Promise<UploadSlot> {
  await requireDocumentsAccess();
  try {
    return await createUploadSlot(String(file.type), Number(file.size));
  } catch (e) {
    return { error: errorText(e, 'Upload could not start') };
  }
}

/** Demo mode only (no storage): the file comes through the server instead. */
export async function demoUploadDocumentFile(fd: FormData): Promise<{ error?: string }> {
  await requireDocumentsAccess();
  const file = fd.get('file');
  if (!(file instanceof File)) return { error: 'Choose a file.' };
  try { await demoStoreFile(s(fd, 'path'), file); return {}; } catch (e) { return { error: errorText(e, 'Upload failed') }; }
}

/* ------------------------------------------------------------------ records */
export async function createDocumentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireDocumentsAccess();
  const file = readFile(fd);
  const { values, error } = readValues(fd);
  if (error || !values) { await discardUpload(file.path).catch(() => undefined); return { error }; }
  let id: string;
  try {
    const bad = await verifyUpload(file);
    if (bad) { await discardUpload(file.path); return { error: bad }; }
    id = (await createDocument(values, file, me)).id;
  } catch (e) {
    await discardUpload(file.path).catch(() => undefined);
    return { error: errorText(e, 'Could not save') };
  }
  await logActivity(actorOf(me), 'create', ENTITY, id, `Added company document “${values.title}”`);
  revalidatePath('/admin', 'layout');
  redirect(`/admin/documents/${encodeURIComponent(id)}?saved=1`);
}

export async function updateDocumentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireDocumentsAccess();
  const id = s(fd, 'id');
  const { values, error } = readValues(fd);
  if (error || !values) return { error };
  try {
    if (!(await getDocument(id))) return { error: 'That document no longer exists.' };
    await updateDocument(id, values);
  } catch (e) {
    return { error: errorText(e, 'Could not save') };
  }
  await logActivity(actorOf(me), 'update', ENTITY, id, `Edited company document “${values.title}”`);
  revalidatePath('/admin', 'layout');
  return { ok: true, message: `Saved “${values.title}”.` };
}

export async function addDocumentVersionAction(fd: FormData): Promise<{ error?: string; version?: number }> {
  const me = await requireDocumentsAccess();
  const id = s(fd, 'id');
  const file = readFile(fd);
  try {
    const doc = await getDocument(id);
    if (!doc) { await discardUpload(file.path); return { error: 'That document no longer exists.' }; }
    const bad = await verifyUpload(file);
    if (bad) { await discardUpload(file.path); return { error: bad }; }
    const v = await addVersion(id, file, me);
    await logActivity(actorOf(me), 'upload', ENTITY, id, `Uploaded version ${v.version} of company document “${doc.title}”`);
    revalidatePath('/admin', 'layout');
    return { version: v.version };
  } catch (e) {
    await discardUpload(file.path).catch(() => undefined);
    return { error: errorText(e, 'Upload failed') };
  }
}

export async function deleteDocumentAction(fd: FormData) {
  const me = await requireDocumentsAccess();
  const id = s(fd, 'id');
  const doc = await getDocument(id);
  if (!doc) redirect('/admin/documents');
  try {
    await deleteDocument(id);
  } catch (e) {
    redirect(`/admin/documents/${encodeURIComponent(id)}?error=${encodeURIComponent(errorText(e, 'Could not delete'))}`);
  }
  await logActivity(actorOf(me), 'delete', ENTITY, id, `Deleted company document “${doc.title}” and its files`);
  revalidatePath('/admin', 'layout');
  redirect('/admin/documents?deleted=1');
}
