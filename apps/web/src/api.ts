/**
 * Thin API client. Shared devices keep their registration in localStorage; the staff
 * session token lives only in memory, so a reload or idle lock always asks for the PIN.
 */
const BASE = '/api';
const DEVICE_KEY = 'hta.device';

export interface DeviceCredentials {
  id: string;
  secret: string;
}

export function getDevice(): DeviceCredentials | null {
  const raw = localStorage.getItem(DEVICE_KEY);
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as DeviceCredentials;
    return d.id && d.secret ? d : null;
  } catch {
    return null;
  }
}

export function saveDevice(d: DeviceCredentials) {
  localStorage.setItem(DEVICE_KEY, JSON.stringify(d));
}

export function forgetDevice() {
  localStorage.removeItem(DEVICE_KEY);
}

let sessionToken: string | null = null;
export function setSession(token: string | null) {
  sessionToken = token;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly hint: string;
  constructor(status: number, code: string, hint: string) {
    super(code);
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

export async function api<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  opts: { background?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const device = getDevice();
  if (device) {
    headers['X-Device-Id'] = device.id;
    headers['X-Device-Secret'] = device.secret;
  }
  if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
  // Every mutating request carries a fresh idempotency key (MASTER_PROMPT 6.2).
  if (method !== 'GET') headers['Idempotency-Key'] = crypto.randomUUID();
  if (opts.background) headers['X-Background'] = '1';

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'error.network');
  }
  const json = (await res.json().catch(() => ({}))) as { error?: { code: string; hint: string } };
  if (!res.ok) {
    throw new ApiError(res.status, json.error?.code ?? 'UNKNOWN', json.error?.hint ?? '');
  }
  return json as T;
}
