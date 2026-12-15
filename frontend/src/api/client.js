// Thin wrapper around fetch for the backend API.
// - session cookie is httpOnly (never readable here)
// - the CSRF cookie is echoed back in the X-CSRF-Token header

export class ApiError extends Error {
  constructor(status, message, body = {}) {
    super(message);
    this.status = status;
    this.fields = body.fields || {};
    this.code = body.code;
  }
}

let onUnauthorized = null;
/** Called when the server says the session is no longer valid. */
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

function csrfToken() {
  const m = document.cookie.match(/(?:^|;\s*)(?:__Host-)?xsrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

async function ensureCsrf() {
  if (!csrfToken()) await fetch('/api/auth/me', { credentials: 'same-origin' });
}

export async function api(method, url, body) {
  if (method !== 'GET') await ensureCsrf();
  let res;
  try {
    res = await fetch(`/api${url}`, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'X-CSRF-Token': csrfToken() } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  let json = {};
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/auth/')) onUnauthorized?.();
    throw new ApiError(res.status, json.error || `Request failed (${res.status}).`, json);
  }
  return json;
}

export const get = (url) => api('GET', url);
export const post = (url, body = {}) => api('POST', url, body);
export const put = (url, body = {}) => api('PUT', url, body);
export const del = (url) => api('DELETE', url);
