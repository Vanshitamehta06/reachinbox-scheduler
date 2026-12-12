import {
  EmailCounts,
  EmailItem,
  ScheduleEmailRequest,
  Sender,
  SlackStatus,
  User,
} from '../types';

const API_BASE = import.meta.env.VITE_API_URL || '';
const TOKEN_STORAGE_KEY = 'reachinbox_auth_token';

function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function setStoredToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore non-JSON error
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const api = {
  getGoogleAuthUrl(): string {
    return `${API_BASE}/api/auth/google`;
  },

  getSlackConnectUrl(): string {
    return `${API_BASE}/api/slack/connect`;
  },

  getBullBoardUrl(): string {
    return `${API_BASE}/admin/queues`;
  },

  async loginWithEmail(email: string, password: string): Promise<{ user: User; token?: string }> {
    const res = await request<{ user: User; token?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.token) setStoredToken(res.token);
    return res;
  },

  async getMe(): Promise<{ user: User }> {
    return request('/api/auth/me');
  },

  async logout(): Promise<void> {
    try {
      await request('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredToken(null);
    }
  },

  async getSlackStatus(): Promise<SlackStatus> {
    return request('/api/slack/status');
  },

  async disconnectSlack(): Promise<void> {
    await request('/api/slack/disconnect', { method: 'DELETE' });
  },

  async getSenders(): Promise<{ senders: Sender[] }> {
    return request('/api/senders');
  },

  async createSender(name: string): Promise<{ sender: Sender }> {
    return request('/api/senders', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  async getEmailCounts(): Promise<EmailCounts> {
    return request('/api/emails/counts');
  },

  async listEmails(params: {
    tab: 'scheduled' | 'sent';
    q?: string;
    senderId?: string;
    status?: string;
  }): Promise<{
    emails: EmailItem[];
    total: number;
    searchSource: 'elasticsearch' | 'postgres' | 'none';
  }> {
    const sp = new URLSearchParams({ tab: params.tab });
    if (params.q) sp.set('q', params.q);
    if (params.senderId) sp.set('senderId', params.senderId);
    if (params.status) sp.set('status', params.status);
    return request(`/api/emails?${sp.toString()}`);
  },

  async getEmailDetail(id: string): Promise<{ email: EmailItem }> {
    return request(`/api/emails/${id}`);
  },

  async toggleStar(id: string): Promise<{ id: string; is_starred: boolean }> {
    return request(`/api/emails/${id}/star`, { method: 'PATCH' });
  },

  async scheduleEmails(payload: ScheduleEmailRequest): Promise<{
    campaignId: string;
    scheduledCount: number;
    startTime: string;
  }> {
    return request('/api/emails/schedule', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
