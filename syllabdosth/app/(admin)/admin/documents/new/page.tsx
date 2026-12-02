import type { Metadata } from 'next';
import { NotSetUp } from '@/components/admin/document-bits';
import { DocumentForm } from '@/components/admin/document-form';
import { PageHeader } from '@/components/admin/ui';
import { DocumentsNotSetUp, listDocuments, requireDocumentsAccess } from '@/lib/company-documents';

export const metadata: Metadata = { title: 'Add company document' };
export const dynamic = 'force-dynamic';

export default async function NewDocumentPage() {
  await requireDocumentsAccess('/admin/documents/new');
  let ready = true;
  try { await listDocuments(); } catch (e) { if (e instanceof DocumentsNotSetUp) ready = false; else throw e; }
  return (
    <>
      <PageHeader title="Add company document" crumbs={[{ href: '/admin/documents', label: 'Company Documents' }, { label: 'Add' }]} sub="The file is uploaded to private storage. Only admins with Company documents access can open it." />
      {ready ? <div className="max-w-4xl"><DocumentForm /></div> : <NotSetUp />}
    </>
  );
}
