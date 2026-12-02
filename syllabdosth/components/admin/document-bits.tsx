/** Server-safe pieces shared by the Company Documents pages. */
import { DOC_CATEGORIES, DOC_STATUSES, expiryOf, type CompanyDocument } from '@/lib/company-documents';
import { fmtDay, StatusBadge } from './ui';

export const docCategory = (v: string) => DOC_CATEGORIES.find((c) => c.value === v)?.label ?? v;

const STATUS_TONE = { active: 'green', under_renewal: 'blue', expired: 'red', archived: 'grey' } as const;
export function DocStatus({ value }: { value: string }) {
  const label = DOC_STATUSES.find((s) => s.value === value)?.label ?? value;
  return <StatusBadge value={label} tone={STATUS_TONE[value as keyof typeof STATUS_TONE] ?? 'grey'} />;
}

/** Expiry date with a red "expired" or orange "expires in N days" badge once inside the reminder window. */
export function DocExpiry({ doc, today }: { doc: Pick<CompanyDocument, 'expires_on' | 'reminder_days' | 'status'>; today: string }) {
  if (!doc.expires_on) return <span className="text-adm-muted">No expiry</span>;
  const date = fmtDay(doc.expires_on);
  const e = expiryOf(doc, today);
  if (!e || e.state === 'ok') return <span>{date}</span>;
  const { days } = e;
  if (days < 0) return <span className="flex flex-col items-start gap-1">{date}<StatusBadge value={`Expired ${-days} day${days === -1 ? '' : 's'} ago`} tone="red" /></span>;
  return <span className="flex flex-col items-start gap-1">{date}<StatusBadge value={days === 0 ? 'Expires today' : `Expires in ${days} day${days === 1 ? '' : 's'}`} tone="orange" /></span>;
}

export function NotSetUp() {
  return (
    <div className="adm-card p-6 text-[14px] leading-relaxed">
      <p className="text-[16px] font-semibold">Company Documents is not set up yet</p>
      <p className="mt-2 text-adm-muted">
        Run <code className="rounded bg-adm-bg px-1.5 py-0.5">supabase/migrations/20261202120000_company_documents.sql</code> in
        Supabase → SQL Editor, then reload this page. Nothing else on the website is affected.
      </p>
    </div>
  );
}
