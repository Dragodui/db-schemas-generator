import type { ExportFormat, JSONSchema } from './types';

const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api').replace(/\/+$/, '');
const TOKEN_KEY = 'token';

/** Fired on window when the server rejects the stored token. */
export const AUTH_EXPIRED_EVENT = 'auth:expired';

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface User {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

export type SchemaData = JSONSchema;

export type ShareAccess = 'none' | 'view' | 'edit';
export type AccessLevel = 'owner' | 'edit' | 'view';

export interface Schema {
  id: number;
  user_id: number;
  name: string;
  data: SchemaData;
  is_public: boolean;
  /** Only present for the owner. */
  share_token?: string;
  share_access: ShareAccess;
  created_at: string;
  updated_at: string;
}

export interface SchemaWithAccess extends Schema {
  access_level: AccessLevel;
}

export interface ShareResponse {
  share_token: string;
  share_access: ShareAccess;
  share_url: string;
}

export interface AuthResult {
  token?: string;
  user: User;
  verification_required?: boolean;
}

function withToken(path: string, shareToken?: string) {
  return shareToken ? `${path}?token=${encodeURIComponent(shareToken)}` : path;
}

export interface ExportResult {
  sql: string;
  format: ExportFormat;
}

class ApiClient {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
    if (typeof window === 'undefined') return;
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  }

  getToken(): string | null {
    if (typeof window !== 'undefined' && !this.token) {
      this.token = localStorage.getItem(TOKEN_KEY);
    }
    return this.token;
  }

  private async fetchRaw(endpoint: string, options: RequestInit = {}): Promise<Response> {
    const headers = new Headers(options.headers);
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const token = this.getToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    let response: Response;
    try {
      response = await fetch(`${API_URL}${endpoint}`, { ...options, headers });
    } catch {
      throw new ApiError('Cannot reach the server. Is the backend running?', 0);
    }

    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: string; code?: string } | null;

      if (response.status === 401 && token) {
        this.setToken(null);
        window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
      }

      throw new ApiError(body?.error || `Request failed (HTTP ${response.status})`, response.status, body?.code);
    }

    return response;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const response = await this.fetchRaw(endpoint, options);
    if (response.status === 204) {
      return undefined as T;
    }
    return response.json() as Promise<T>;
  }

  // Auth
  async register(name: string, email: string, password: string) {
    const data = await this.request<AuthResult>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    if (data.token) this.setToken(data.token);
    return data;
  }

  verifyEmail(token: string) {
    return this.request<{ message: string }>(`/auth/verify?token=${encodeURIComponent(token)}`);
  }

  resendVerification(email: string) {
    return this.request<{ message: string }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async login(email: string, password: string) {
    const data = await this.request<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    this.setToken(data.token);
    return data;
  }

  me() {
    return this.request<User>('/auth/me');
  }

  logout() {
    this.setToken(null);
  }

  // Schemas
  createSchema(name: string, data: SchemaData, isPublic = false) {
    return this.request<SchemaWithAccess>('/schemas', {
      method: 'POST',
      body: JSON.stringify({ name, data, is_public: isPublic }),
    });
  }

  getMySchemas() {
    return this.request<Schema[]>('/schemas');
  }

  getPublicSchemas() {
    return this.request<Schema[]>('/schemas/public');
  }

  getSchema(id: number, shareToken?: string) {
    return this.request<SchemaWithAccess>(withToken(`/schemas/${id}`, shareToken));
  }

  getSchemaByShareToken(token: string) {
    return this.request<SchemaWithAccess>(`/shared/${encodeURIComponent(token)}`);
  }

  updateSchema(
    id: number,
    updates: Partial<{ name: string; data: SchemaData; is_public: boolean }>,
    shareToken?: string
  ) {
    return this.request<SchemaWithAccess>(withToken(`/schemas/${id}`, shareToken), {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  }

  updateShareSettings(id: number, access: ShareAccess) {
    return this.request<ShareResponse>(`/schemas/${id}/share`, {
      method: 'PUT',
      body: JSON.stringify({ access }),
    });
  }

  regenerateShareToken(id: number) {
    return this.request<ShareResponse>(`/schemas/${id}/share/regenerate`, { method: 'POST' });
  }

  deleteSchema(id: number) {
    return this.request<void>(`/schemas/${id}`, { method: 'DELETE' });
  }

  // Export
  exportSchema(id: number, format: ExportFormat, shareToken?: string) {
    const token = shareToken ? `&token=${encodeURIComponent(shareToken)}` : '';
    return this.request<ExportResult>(`/schemas/${id}/export?format=${format}${token}`);
  }

  exportDirect(data: SchemaData, format: ExportFormat) {
    return this.request<ExportResult>('/export', {
      method: 'POST',
      body: JSON.stringify({ data, format }),
    });
  }
}

export const api = new ApiClient();

/** Saves text as a file in the browser. */
export function downloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Turns a schema name into a safe file name stem. */
export function fileStem(name: string | undefined) {
  const stem = (name || '').trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return stem || 'schema';
}
