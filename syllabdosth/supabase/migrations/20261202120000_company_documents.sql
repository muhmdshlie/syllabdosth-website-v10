-- ============================================================================
-- Company Documents & Licenses (Admin → Company Documents).
-- Run after 0003_admin_panel.sql. Safe to re-run. Adds two new tables, one
-- private storage bucket and (once) a Staff record for the owner's login.
-- No existing row is changed or deleted.
--
--   company_documents       one row per document: title, category, number,
--                           issuing authority, issue / expiry dates, status
--   company_document_files  every uploaded file of a document (version 1, 2…);
--                           current_file_id on the document is the latest one
--   storage bucket          'company-documents', PRIVATE: files are only ever
--                           opened through 60-second signed links that the
--                           server creates after checking access
--
-- Who can open the section: an admin whose Staff record (Admin → Staff) is
-- active, linked to their login, and has "Everything" or "Company documents"
-- ticked under Responsibilities. The server checks this on every page,
-- download and change. RLS is on with no policies, so the public API (anon /
-- logged-in users) can never read these tables or files.
--
-- Rollback (deletes every stored document record; empty the bucket first in
-- Storage → company-documents, then delete the bucket there):
--   drop table if exists public.company_document_files;
--   drop table if exists public.company_documents;
-- ============================================================================

create table if not exists public.company_documents (
  id text primary key default gen_random_uuid()::text,
  title text not null check (char_length(title) between 1 and 200),
  category text not null default 'other' check (category in (
    'registration', 'license', 'tax', 'certificate', 'agreement', 'trademark', 'banking', 'insurance', 'other')),
  document_number text not null default '' check (char_length(document_number) <= 120),
  issuing_authority text not null default '' check (char_length(issuing_authority) <= 200),
  issued_on date,
  expires_on date,
  reminder_days integer not null default 30 check (reminder_days between 0 and 365),
  status text not null default 'active' check (status in ('active', 'under_renewal', 'expired', 'archived')),
  notes text not null default '' check (char_length(notes) <= 4000),
  current_file_id text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_documents_dates_in_order check (issued_on is null or expires_on is null or issued_on <= expires_on)
);

create table if not exists public.company_document_files (
  id text primary key default gen_random_uuid()::text,
  document_id text not null references public.company_documents (id) on delete cascade,
  version integer not null check (version >= 1),
  path text not null unique,
  name text not null,
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 20971520),
  uploaded_by uuid references public.profiles (id) on delete set null,
  uploaded_by_name text not null default '',
  created_at timestamptz not null default now(),
  unique (document_id, version)
);

create index if not exists company_documents_expires_idx on public.company_documents (expires_on);
create index if not exists company_document_files_document_idx on public.company_document_files (document_id, version desc);

alter table public.company_documents enable row level security;
alter table public.company_document_files enable row level security;
revoke all on table public.company_documents from anon, authenticated;
revoke all on table public.company_document_files from anon, authenticated;
grant all on table public.company_documents to service_role;
grant all on table public.company_document_files to service_role;
-- No policies: only the website's server (service role) reads or writes these tables.

-- ---------------------------------------------------------------- private storage bucket
-- The app also creates it (private) on the first upload.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('company-documents', 'company-documents', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

-- ---------------------------------------------------------------- first person with access
-- Gives the owner's admin login (syllabdosth@gmail.com) a Staff record with "Everything", so
-- someone can open the section. Skipped if that login already has a Staff record.
insert into public.staff (name, email, user_id, designation, department, permissions, status)
select coalesce(nullif(p.full_name, ''), 'Owner'), p.email, p.id, 'Owner', 'Management', array['all'], 'active'
from public.profiles p
where lower(p.email) = 'syllabdosth@gmail.com' and p.role = 'admin'
  and not exists (select 1 from public.staff s where s.user_id = p.id);

-- Check (read-only): who can open Company Documents now.
--   select s.name, p.email, s.status, s.permissions from public.staff s join public.profiles p on p.id = s.user_id
--   where p.role = 'admin' and s.status = 'active' and (s.permissions && array['all', 'documents']);
