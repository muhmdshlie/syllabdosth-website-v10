import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { demoFile, getFile, hasDocumentsAccess, signedFileUrl } from '@/lib/company-documents';
import { isDemo } from '@/lib/config';

export const dynamic = 'force-dynamic';

const PRIVATE = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' };

/** Opens one stored file through a 60-second signed link, after the same access check as the pages. */
export async function GET(req: NextRequest, { params }: { params: { id: string; fileId: string } }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent('/admin/documents')}`, req.url));
  if (!(await hasDocumentsAccess(user))) return new NextResponse('Not found', { status: 404, headers: PRIVATE });
  const download = req.nextUrl.searchParams.get('download') === '1';
  try {
    const file = await getFile(params.id, params.fileId);
    if (!file) return new NextResponse('Not found', { status: 404, headers: PRIVATE });
    if (isDemo) {
      const blob = demoFile(file.path);
      if (!blob) return new NextResponse('Not found', { status: 404, headers: PRIVATE });
      const disposition = `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`;
      return new NextResponse(new Uint8Array(blob.data), { headers: { ...PRIVATE, 'content-type': blob.mime, 'content-disposition': disposition, 'x-content-type-options': 'nosniff' } });
    }
    return NextResponse.redirect(await signedFileUrl(file, download), { status: 302, headers: PRIVATE });
  } catch {
    return new NextResponse('Could not open the file', { status: 500, headers: PRIVATE });
  }
}
