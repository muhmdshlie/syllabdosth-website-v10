'use client';
/** Company Documents: add / edit form and "upload a new version". Files go straight to the private bucket. */
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { addDocumentVersionAction, createDocumentAction, demoUploadDocumentFile, startDocumentUpload, updateDocumentAction } from '@/app/company-documents-actions';
import type { ActionState } from '@/lib/action-state';
import { checkDocumentFile, DOC_CATEGORIES, DOC_STATUSES } from '@/lib/company-documents-options';
import { Icon } from './icons';

type Uploaded = { path: string; name: string; type: string; size: number };

/** Sends one file to a fresh signed upload link (or, in demo mode, through the server). */
async function uploadDocumentFile(file: File): Promise<{ error?: string; file?: Uploaded }> {
  const bad = checkDocumentFile(file.type, file.size);
  if (bad) return { error: bad };
  const slot = await startDocumentUpload({ type: file.type, size: file.size });
  if (slot.error || !slot.path) return { error: slot.error ?? 'Upload could not start' };
  if (slot.url) {
    try {
      const res = await fetch(slot.url, { method: 'PUT', headers: { 'content-type': file.type, 'x-upsert': 'false' }, body: file });
      if (!res.ok) return { error: `Upload failed (${res.status}). Try again.` };
    } catch {
      return { error: 'Upload failed. Check your connection and try again.' };
    }
  } else {
    const fd = new FormData();
    fd.set('path', slot.path);
    fd.set('file', file);
    const r = await demoUploadDocumentFile(fd);
    if (r.error) return { error: r.error };
  }
  return { file: { path: slot.path, name: file.name, type: file.type, size: file.size } };
}

const addFile = (fd: FormData, f: Uploaded) => {
  fd.set('file_path', f.path); fd.set('file_name', f.name); fd.set('file_type', f.type); fd.set('file_size', String(f.size));
};

export type DocValues = {
  id?: string; title: string; category: string; document_number: string; issuing_authority: string;
  issued_on: string | null; expires_on: string | null; reminder_days: number; status: string; notes: string;
};

export function DocumentForm({ doc }: { doc?: DocValues }) {
  const creating = !doc?.id;
  const [state, setState] = useState<ActionState>({});
  const [busy, start] = useTransition();
  const [step, setStep] = useState('');
  const [uploadError, setUploadError] = useState('');

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const file = fd.get('file');
    fd.delete('file');
    setUploadError('');
    setState({});
    start(async () => {
      if (creating) {
        if (!(file instanceof File) || !file.size) { setUploadError('Choose the document file to upload.'); return; }
        setStep('Uploading file…');
        const up = await uploadDocumentFile(file);
        if (up.error || !up.file) { setUploadError(up.error ?? 'Upload failed'); setStep(''); return; }
        addFile(fd, up.file);
      }
      setStep('Saving…');
      // Server actions called directly; a successful "add" redirects to the new document.
      setState((await (creating ? createDocumentAction : updateDocumentAction)({}, fd)) ?? {});
      setStep('');
    });
  };

  const error = uploadError || state.error;
  const v = doc ?? { title: '', category: 'license', document_number: '', issuing_authority: '', issued_on: null, expires_on: null, reminder_days: 30, status: 'active', notes: '' };
  return (
    <form onSubmit={onSubmit} className="adm-card p-5">
      {doc?.id && <input type="hidden" name="id" value={doc.id} />}
      {error && <p role="alert" className="mb-4 rounded-xl border border-adm-red/30 bg-adm-red-soft px-4 py-3 text-[14px] font-medium text-[#b3321a]">{error}</p>}
      {state.ok && state.message && !busy && <p role="status" className="mb-4 rounded-xl border border-adm-green/30 bg-adm-green-soft px-4 py-3 text-[14px] font-medium text-[#16784f]">{state.message}</p>}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="md:col-span-2">
          <label htmlFor="doc-title" className="adm-label">Title <span className="text-adm-red">*</span></label>
          <input id="doc-title" name="title" required maxLength={200} defaultValue={v.title} className="adm-input" placeholder="e.g. GST registration certificate" />
        </div>
        <div>
          <label htmlFor="doc-category" className="adm-label">Category <span className="text-adm-red">*</span></label>
          <select id="doc-category" name="category" required defaultValue={v.category} className="adm-input">
            {DOC_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="doc-status" className="adm-label">Status</label>
          <select id="doc-status" name="status" defaultValue={v.status} className="adm-input">
            {DOC_STATUSES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="doc-number" className="adm-label">Document / registration number</label>
          <input id="doc-number" name="document_number" maxLength={120} defaultValue={v.document_number} className="adm-input" placeholder="e.g. 29ABCDE1234F1Z5" />
        </div>
        <div>
          <label htmlFor="doc-authority" className="adm-label">Issued by</label>
          <input id="doc-authority" name="issuing_authority" maxLength={200} defaultValue={v.issuing_authority} className="adm-input" placeholder="e.g. GST Department, Govt. of India" />
        </div>
        <div>
          <label htmlFor="doc-issued" className="adm-label">Issue date</label>
          <input id="doc-issued" name="issued_on" type="date" defaultValue={v.issued_on ?? ''} className="adm-input" />
        </div>
        <div>
          <label htmlFor="doc-expires" className="adm-label">Expiry / renewal date</label>
          <input id="doc-expires" name="expires_on" type="date" defaultValue={v.expires_on ?? ''} className="adm-input" />
          <p className="adm-help">Leave empty if it never expires.</p>
        </div>
        <div>
          <label htmlFor="doc-reminder" className="adm-label">Remind me before expiry (days)</label>
          <input id="doc-reminder" name="reminder_days" type="number" min={0} max={365} step={1} defaultValue={v.reminder_days} className="adm-input" />
          <p className="adm-help">The admin bell and the list flag it this many days ahead.</p>
        </div>
        {creating && (
          <div>
            <label htmlFor="doc-file" className="adm-label">File <span className="text-adm-red">*</span></label>
            <input id="doc-file" name="file" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="adm-input !py-2" />
            <p className="adm-help">PDF, JPG, PNG or WebP · up to 20 MB. Stored privately.</p>
          </div>
        )}
        <div className="md:col-span-2">
          <label htmlFor="doc-notes" className="adm-label">Notes</label>
          <textarea id="doc-notes" name="notes" rows={4} maxLength={4000} defaultValue={v.notes} className="adm-input resize-y leading-relaxed" placeholder="Where the original is kept, renewal steps, contact person…" />
        </div>
      </div>
      <div className="mt-6 flex items-center gap-3">
        <button type="submit" className="adm-btn-primary" disabled={busy}><Icon name={creating ? 'upload' : 'check'} size={18} />{busy ? step || 'Saving…' : creating ? 'Upload & save' : 'Save changes'}</button>
      </div>
    </form>
  );
}

/** Upload a renewed / corrected file. The old versions stay available. */
export function VersionUpload({ id }: { id: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const send = (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    start(async () => {
      const up = await uploadDocumentFile(file);
      if (up.error || !up.file) { setMsg({ ok: false, text: up.error ?? 'Upload failed' }); return; }
      const fd = new FormData();
      fd.set('id', id);
      addFile(fd, up.file);
      const r = await addDocumentVersionAction(fd);
      setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: `Version ${r.version} uploaded. It is now the current file.` });
      router.refresh();
    });
  };
  return (
    <div>
      <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { send(e.target.files?.[0]); e.target.value = ''; }} aria-label="Choose the new version" />
      <button type="button" className="adm-btn-outline" disabled={busy} onClick={() => input.current?.click()}><Icon name="upload" size={18} />{busy ? 'Uploading…' : 'Upload new version'}</button>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-3 text-[14px] font-medium ${msg.ok ? 'text-[#16784f]' : 'text-adm-red'}`}>{msg.text}</p>}
    </div>
  );
}
