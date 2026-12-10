const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {}, isFormData = false } = options;

  const finalHeaders = { ...headers };
  if (!isFormData && body !== undefined) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers: finalHeaders,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data?.details;
    throw err;
  }

  return data;
}

export async function fetchResumeBlobUrl(resumeId) {
  const res = await fetch(`${API_BASE}/resumes/${resumeId}/download?inline=true`, {
    credentials: 'include'
  });
  if (!res.ok) {
    throw new Error('Failed to load résumé PDF');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
