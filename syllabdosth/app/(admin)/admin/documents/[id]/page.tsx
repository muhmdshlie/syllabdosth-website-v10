import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { deleteDocumentAction } from '@/app/company-documents-actions';
import { ConfirmSubmit } from '@/components/admin/controls';
import { DocExpiry, DocStatus, docCategory, NotSetUp } from '@/components/admin/document-bits';
import { DocumentForm, VersionUpload } from '@/components/admin/document-form';
import { Icon } from '@/components/admin/icons';
import { Card, Flash, fmtDateTime, PageHeader } from '@/components/admin/ui';
import { DocumentsNotSetUp, getDocument, listFiles, requireDocumentsAccess, todayIST, type CompanyDocument, type CompanyDocumentFile } from '@/lib/company-documents';

export const metadata: Metadata = { title: 'Company document' };
export const dynamic = 'force-dynamic';

const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default async function DocumentPage({ params, searchParams }: { params: { id: string }; searchParams: { saved?: string; error?: string } }) {
  await requireDocumentsAccess(`/admin/documents/${encodeURIComponent(params.id)}`);
  let doc: CompanyDocument | null;
  let files: CompanyDocumentFile[];
  try {
    [doc, files] = await Promise.all([getDocument(params.id), listFiles(params.id)]);
  } catch (e) {
    if (e instanceof DocumentsNotSetUp) return <><PageHeader title="Company document" crumbs={[{ href: '/admin/documents', label: 'Company Documents' }]} /><NotSetUp /></>;
    throw e;
  }
  if (!doc) notFound();
  const base = `/admin/documents/${encodeURIComponent(doc.id)}`;
  const current = files.find((f) => f.id === doc.current_file_id) ?? files[0];

  return (
    <>
      <PageHeader
        title={doc.title}
        crumbs={[{ href: '/admin/documents', label: 'Company Documents' }, { label: doc.title }]}
        sub={<span className="flex flex-wrap items-center gap-2">{docCategory(doc.category)} <DocStatus value={doc.status} /></span>}
        actions={current && <>
          <a href={`${base}/file/${encodeURIComponent(current.id)}`} target="_blank" rel="noreferrer" className="adm-btn-outline"><Icon name="eye" size={18} />View file</a>
          <a href={`${base}/file/${encodeURIComponent(current.id)}?download=1`} className="adm-btn-primary"><Icon name="download" size={18} />Download</a>
        </>}
      />
      {searchParams.saved && <Flash>Document saved.</Flash>}
      {searchParams.error && <Flash tone="red">{searchParams.error}</Flash>}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <DocumentForm doc={doc} />
        <div className="space-y-6">
          <Card title="Expiry">
            <div className="text-[14px]"><DocExpiry doc={doc} today={todayIST()} /></div>
            {doc.expires_on && <p className="adm-help">Flagged {doc.reminder_days} days before it expires.</p>}
          </Card>
          <Card title="Files" action={<VersionUpload id={doc.id} />} pad={false}>
            {files.length === 0 ? <p className="p-5 text-[14px] text-adm-muted">No file uploaded.</p> : (
              <ul>
                {files.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 border-b border-adm-line px-5 py-3 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium" title={f.name}>
                        v{f.version} · {f.name} {f.id === current?.id && <span className="adm-badge ml-1 bg-adm-green-soft text-[#16784f]">Current</span>}
                      </p>
                      <p className="text-[12px] text-adm-muted">{size(f.size_bytes)} · {fmtDateTime(f.created_at)}{f.uploaded_by_name ? ` · ${f.uploaded_by_name}` : ''}</p>
                    </div>
                    <a href={`${base}/file/${encodeURIComponent(f.id)}`} target="_blank" rel="noreferrer" className="adm-btn-ghost !p-2" title="View" aria-label={`View version ${f.version}`}><Icon name="eye" size={18} /></a>
                    <a href={`${base}/file/${encodeURIComponent(f.id)}?download=1`} className="adm-btn-ghost !p-2" title="Download" aria-label={`Download version ${f.version}`}><Icon name="download" size={18} /></a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Delete document">
            <p className="mb-3 text-[14px] text-adm-muted">Removes this record and all {files.length} stored file{files.length === 1 ? '' : 's'} for good.</p>
            <form action={deleteDocumentAction} className="flex items-center gap-2">
              <input type="hidden" name="id" value={doc.id} />
              <ConfirmSubmit label={`Delete ${doc.title}`} confirm="Yes, delete it" />
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
