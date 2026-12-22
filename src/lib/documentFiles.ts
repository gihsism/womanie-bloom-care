// Uploaded health documents: how the browser stores and opens them.
//
// The browser never holds a document's storage (Blob) URL after upload.
// Every open/download/preview goes through /api/docs/file by document id,
// which checks the session (owner, or a doctor with an approved
// connection) and streams the file.

/** Same-origin URL that serves a document's original file to an authorised session. */
export function documentFileUrl(documentId: string): string {
  return `/api/docs/file?id=${encodeURIComponent(documentId)}`;
}

/** Opens a document's original file in a new tab through the authorised proxy. */
export function openDocumentFile(documentId: string): void {
  window.open(documentFileUrl(documentId), '_blank', 'noopener,noreferrer');
}

// Health documents are only ever stored privately: a private blob answers
// only to the server's store token, a public one to anyone with the link.
// The server says whether private storage is switched on (GET /api/upload,
// BLOB_DOCUMENT_ACCESS=private); if it is not, or the check fails, or the
// store refuses a private upload, the upload FAILS with a plain message.
// There is deliberately no fallback to a public upload.
export const PRIVATE_UPLOAD_UNAVAILABLE =
  "Your document wasn't uploaded: secure storage isn't available right now. Please try again later.";

async function privateStorageOn(): Promise<boolean> {
  try {
    const r = await fetch('/api/upload', { method: 'GET', credentials: 'same-origin' });
    if (!r.ok) return false;
    const { access } = await r.json();
    return access === 'private';
  } catch {
    return false;
  }
}

/**
 * Uploads a document straight from the browser to Vercel Blob (bypasses the
 * 4.5 MB serverless body cap), privately. Returns the Blob result; its URL
 * is written once to health_documents.file_path and never read back.
 * Throws PRIVATE_UPLOAD_UNAVAILABLE when private storage is not available.
 */
export async function uploadDocumentBlob(pathname: string, file: File, clientPayload?: string): Promise<{ url: string }> {
  if (!(await privateStorageOn())) throw new Error(PRIVATE_UPLOAD_UNAVAILABLE);
  const { upload } = await import('@vercel/blob/client');
  const opts = { handleUploadUrl: '/api/upload', contentType: file.type, ...(clientPayload ? { clientPayload } : {}) };
  try {
    return await upload(pathname, file, { ...opts, access: 'private' });
  } catch {
    throw new Error(PRIVATE_UPLOAD_UNAVAILABLE);
  }
}

// Upload limits shared by the patient's own upload and a doctor sending a
// document (the server enforces the same list and size in /api/upload).
export const DOCUMENT_MAX_BYTES = 200 * 1024 * 1024;
const DOCUMENT_MIMES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
];
const DOCUMENT_EXTS = ['pdf', 'docx', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];

/** null when the file can be uploaded, else what to tell the user. */
export function documentFileProblem(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  if (file.size > DOCUMENT_MAX_BYTES) return 'Please select a file smaller than 200 MB.';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!DOCUMENT_EXTS.includes(ext) || (file.type && !DOCUMENT_MIMES.includes(file.type))) {
    return 'Please choose a PDF, DOCX or image (JPG, PNG, WebP, HEIC).';
  }
  return null;
}

export interface SentDocument {
  id: string;
  file_name: string;
  has_file: boolean;
  document_type: string;
  uploaded_at: string | null;
  notes: string | null;
  sent_by_me: true;
  ai_summary: null;
  ai_suggested_name: null;
}

/**
 * Doctor side: uploads a file into the patient's Records. The file goes to
 * the patient's own folder (the server checks the approved connection
 * before issuing the upload token), is registered as her document, and
 * its analysis is started like one of her own uploads.
 */
export async function sendDocumentToPatient(
  patientId: string,
  file: File,
  opts: { note?: string; documentType?: string } = {},
): Promise<SentDocument> {
  const safeName = file.name.replace(/[\\/]/g, '_');
  const blob = await uploadDocumentBlob(
    `${patientId}/${Date.now()}-${safeName}`,
    file,
    JSON.stringify({ forPatient: patientId }),
  );
  const r = await fetch('/api/docs/from-doctor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      patientId,
      url: blob.url,
      fileName: file.name,
      mimeType: file.type,
      documentType: opts.documentType,
      note: opts.note,
    }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !body?.document) throw new Error(body?.error || 'Could not send the document');
  const doc = body.document as SentDocument;
  // Fire-and-forget, same as the patient's own upload: the server reads the
  // file from the document row, and the patient's Records re-dispatch it
  // later (pending-retries) if this request is lost.
  fetch('/api/analyze-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      documentId: doc.id,
      userId: patientId,
      fileName: file.name,
      mimeType: file.type,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
    keepalive: true,
  }).catch(() => undefined);
  return doc;
}

/** One of her documents a connected doctor sent (GET /api/docs/from-doctor). */
export interface DoctorSentDocument {
  id: string;
  doctor_name: string;
  note: string | null;
  uploaded_at: string | null;
}

export const DOCTOR_DOC_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/** Doctor-sent documents from the last 14 days, newest first: the in-app notice. */
export function recentDoctorDocuments(docs: DoctorSentDocument[], now = Date.now()): DoctorSentDocument[] {
  const cutoff = now - DOCTOR_DOC_WINDOW_MS;
  return docs
    .filter(d => d.uploaded_at && Date.parse(d.uploaded_at) >= cutoff)
    .sort((a, b) => Date.parse(b.uploaded_at!) - Date.parse(a.uploaded_at!));
}

/** Her doctor-sent documents; empty on any failure (labels are best effort). */
export async function fetchDoctorSentDocuments(): Promise<DoctorSentDocument[]> {
  try {
    const r = await fetch('/api/docs/from-doctor');
    if (!r.ok) return [];
    const body = await r.json();
    return Array.isArray(body?.documents) ? body.documents as DoctorSentDocument[] : [];
  } catch {
    return [];
  }
}
