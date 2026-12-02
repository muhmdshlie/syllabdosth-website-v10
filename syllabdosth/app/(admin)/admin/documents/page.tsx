import type { Metadata } from 'next';
import Link from 'next/link';
import { AutoSubmitSelect } from '@/components/admin/controls';
import { DocExpiry, DocStatus, docCategory, NotSetUp } from '@/components/admin/document-bits';
import { Icon } from '@/components/admin/icons';
import { Empty, Flash, fmtDay, PageHeader } from '@/components/admin/ui';
import {
  DOC_CATEGORIES, DOC_STATUSES, DocumentsNotSetUp, expiryOf, listDocuments, listFiles, requireDocumentsAccess, todayIST,
  type CompanyDocument, type CompanyDocumentFile,
} from '@/lib/company-documents';

export const metadata: Metadata = { title: 'Company Documents' };
export const dynamic = 'force-dynamic';

const STATUS_FILTER = [{ value: 'expiring', label: 'Expiring or expired' }, ...DOC_STATUSES];

export default async function DocumentsPage({ searchParams }: { searchParams: { q?: string; category?: string; status?: string; deleted?: string } }) {
  await requireDocumentsAccess();
  let docs: CompanyDocument[] = [];
  let files: CompanyDocumentFile[] = [];
  try {
    [docs, files] = await Promise.all([listDocuments(), listFiles()]);
  } catch (e) {
    if (e instanceof DocumentsNotSetUp) return <><PageHeader title="Company Documents" crumbs={[{ label: 'Company Documents' }]} /><NotSetUp /></>;
    throw e;
  }
  const today = todayIST();
  const q = (searchParams.q ?? '').trim().toLowerCase();
  const category = searchParams.category ?? '';
  const status = searchParams.status ?? '';
  const versions = new Map<string, number>();
  for (const f of files) versions.set(f.document_id, (versions.get(f.document_id) ?? 0) + 1);
  const rows = docs.filter((d) => {
    if (q && ![d.title, d.document_number, d.issuing_authority, d.notes].some((x) => x.toLowerCase().includes(q))) return false;
    if (category && d.category !== category) return false;
    if (status === 'expiring') { const e = expiryOf(d, today); return !!e && e.state !== 'ok'; }
    return !status || d.status === status;
  });
  const expiring = docs.filter((d) => { const e = expiryOf(d, today); return e && e.state !== 'ok'; }).length;
  const filtered = !!(q || category || status);

  return (
    <>
      <PageHeader
        title="Company Documents"
        crumbs={[{ label: 'Company Documents' }]}
        sub="Official documents, licenses, registrations, tax papers and agreements. Stored privately: only admins given access under Staff can see them."
        actions={<Link href="/admin/documents/new" className="adm-btn-primary"><Icon name="plus" size={18} />Add document</Link>}
      />
      {searchParams.deleted && <Flash>Deleted.</Flash>}
      {expiring > 0 && status !== 'expiring' && (
        <Flash tone="orange"><Link href="/admin/documents?status=expiring" className="underline">{expiring} document{expiring === 1 ? ' needs' : 's need'} renewal soon or {expiring === 1 ? 'has' : 'have'} expired.</Link></Flash>
      )}

      <div className="adm-card overflow-hidden">
        <form method="get" className="flex flex-wrap items-center gap-2 border-b border-adm-line p-4" role="search">
          <div className="relative min-w-[220px] flex-1">
            <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-adm-muted" />
            <input name="q" defaultValue={searchParams.q} placeholder="Search title, number, issuer, notes…" className="adm-input !pl-10" aria-label="Search company documents" />
          </div>
          <AutoSubmitSelect name="category" value={category} label="Category" options={DOC_CATEGORIES} />
          <AutoSubmitSelect name="status" value={status} label="Status" options={STATUS_FILTER} />
          <button className="adm-btn-outline" type="submit">Search</button>
          {filtered && <Link href="/admin/documents" className="adm-btn-ghost">Clear</Link>}
        </form>

        {rows.length === 0 ? (
          <Empty
            title={filtered ? 'Nothing matches' : 'No company documents yet'}
            text={filtered ? 'Try a different search or clear the filters.' : 'Add your registration certificates, licenses, GST and PAN papers, and agreements.'}
            action={!filtered ? <Link href="/admin/documents/new" className="adm-btn-primary"><Icon name="plus" size={18} />Add document</Link> : undefined}
          />
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#F8FBFA]">
                <tr className="border-b border-adm-line">
                  <th className="adm-th">Document</th><th className="adm-th">Category</th><th className="adm-th">Issued by</th>
                  <th className="adm-th">Issued</th><th className="adm-th">Expiry</th><th className="adm-th">Status</th>
                  <th className="adm-th text-right"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const href = `/admin/documents/${encodeURIComponent(d.id)}`;
                  const n = versions.get(d.id) ?? 0;
                  return (
                    <tr key={d.id} className="border-b border-adm-line last:border-0 hover:bg-[#FAFDFC]">
                      <td className="adm-td">
                        <Link href={href} className="font-medium hover:text-adm-green">{d.title}</Link>
                        <p className="text-[12px] text-adm-muted">{[d.document_number, n > 1 ? `${n} versions` : ''].filter(Boolean).join(' · ') || '—'}</p>
                      </td>
                      <td className="adm-td whitespace-nowrap">{docCategory(d.category)}</td>
                      <td className="adm-td">{d.issuing_authority || '—'}</td>
                      <td className="adm-td whitespace-nowrap">{fmtDay(d.issued_on)}</td>
                      <td className="adm-td whitespace-nowrap"><DocExpiry doc={d} today={today} /></td>
                      <td className="adm-td"><DocStatus value={d.status} /></td>
                      <td className="adm-td">
                        <div className="flex items-center justify-end gap-0.5">
                          {d.current_file_id && <>
                            <a href={`${href}/file/${encodeURIComponent(d.current_file_id)}`} target="_blank" rel="noreferrer" className="adm-btn-ghost !p-2" title="View file" aria-label={`View ${d.title}`}><Icon name="eye" size={18} /></a>
                            <a href={`${href}/file/${encodeURIComponent(d.current_file_id)}?download=1`} className="adm-btn-ghost !p-2" title="Download" aria-label={`Download ${d.title}`}><Icon name="download" size={18} /></a>
                          </>}
                          <Link href={href} className="adm-btn-ghost !p-2" title="Edit" aria-label={`Edit ${d.title}`}><Icon name="edit" size={18} /></Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
