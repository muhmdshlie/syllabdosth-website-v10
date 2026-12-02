/** Company Documents choices, shared by the server and the admin forms. */
export const DOC_TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_DOC_BYTES = 20 * 1024 * 1024;

export const DOC_CATEGORIES = [
  { value: 'registration', label: 'Registration & incorporation' },
  { value: 'license', label: 'Licenses & permits' },
  { value: 'tax', label: 'Tax (GST, PAN, TDS)' },
  { value: 'certificate', label: 'Certificates' },
  { value: 'agreement', label: 'Legal agreements' },
  { value: 'trademark', label: 'Trademarks & IP' },
  { value: 'banking', label: 'Banking & finance' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'other', label: 'Other' },
];
export const DOC_STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'under_renewal', label: 'Under renewal' },
  { value: 'expired', label: 'Expired' },
  { value: 'archived', label: 'Archived' },
];

export function checkDocumentFile(mime: string, size: number): string | null {
  if (!DOC_TYPES[mime]) return 'Upload a PDF, JPG, PNG or WebP file.';
  if (!(size > 0)) return 'That file is empty.';
  if (size > MAX_DOC_BYTES) return 'Files must be 20 MB or smaller.';
  return null;
}
