import { ApiRequestError, apiRequest, type AccessTokenGetter } from '../../auth/authenticated-api';

export type WorkspaceSettings = {
  min_individual_peer_reviewers: number;
  min_aggregate_evaluatees: number;
  ai_enabled: boolean;
  ai_model: string | null;
  updated_at: string | null;
  default_model: string | null;
  api_key_configured: boolean;
};

type WorkspaceSettingsUpdate = Partial<
  Pick<WorkspaceSettings, 'min_individual_peer_reviewers' | 'min_aggregate_evaluatees' | 'ai_enabled' | 'ai_model'>
>;

export type PermissionMatrix = {
  roles: {
    id: number;
    name: string;
    description: string | null;
    built_in: boolean;
    active_users: number;
    permissions: string[];
  }[];
  permissions: { name: string; description: string }[];
};

export type AuditCategory =
  'lifecycle' | 'archive' | 'operation' | 'privacy' | 'ai' | 'permissions' | 'accounts' | 'notifications';

export type AuditEntry = {
  id: string;
  category: AuditCategory;
  occurred_at: string;
  actor_user_id: number | null;
  actor_name: string | null;
  is_automatic: boolean;
  campaign_id: number | null;
  campaign_name: string | null;
  summary: string;
};

async function request<T>(
  getAccessToken: AccessTokenGetter,
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  try {
    return await apiRequest<T>(getAccessToken, path, {
      fallback: 'Workspace settings request failed. Try again.',
      ...init,
    });
  } catch (error) {
    // FastAPI reports out-of-range fields as a list, which has no single message to show.
    if (error instanceof ApiRequestError && error.status === 422 && !error.detail) {
      throw new Error('Some values are out of range. Check the highlighted fields and try again.', { cause: error });
    }
    throw error;
  }
}

const json = (method: string, body: unknown) => ({ method, json: body });

export function fetchWorkspaceSettings(getAccessToken: AccessTokenGetter, signal?: AbortSignal) {
  return request<WorkspaceSettings>(getAccessToken, '/workspace/settings', { signal });
}

export function patchWorkspaceSettings(getAccessToken: AccessTokenGetter, changes: WorkspaceSettingsUpdate) {
  return request<WorkspaceSettings>(getAccessToken, '/workspace/settings', json('PATCH', changes));
}

export function fetchPermissionMatrix(getAccessToken: AccessTokenGetter, signal?: AbortSignal) {
  return request<PermissionMatrix>(getAccessToken, '/workspace/permissions', { signal });
}

export function savePermissionMatrix(
  getAccessToken: AccessTokenGetter,
  roles: { role_id: number; permissions: string[] }[],
) {
  return request<PermissionMatrix>(getAccessToken, '/workspace/permissions', json('PUT', { roles }));
}

export function createSystemRole(
  getAccessToken: AccessTokenGetter,
  role: { name: string; description?: string | null; copy_from_role_id?: number | null },
) {
  return request<PermissionMatrix>(getAccessToken, '/workspace/permissions/roles', json('POST', role));
}

export function deleteSystemRole(getAccessToken: AccessTokenGetter, roleId: number) {
  return request<PermissionMatrix>(getAccessToken, `/workspace/permissions/roles/${roleId}`, { method: 'DELETE' });
}

export function fetchAuditLog(
  getAccessToken: AccessTokenGetter,
  options: {
    category: AuditCategory | null;
    offset: number;
    limit: number;
    signal?: AbortSignal;
  },
) {
  const query = new URLSearchParams({ offset: String(options.offset), limit: String(options.limit) });
  if (options.category) query.set('category', options.category);
  return request<{ entries: AuditEntry[]; has_more: boolean }>(getAccessToken, `/workspace/audit?${query}`, {
    signal: options.signal,
  });
}

export type ReminderDefaults = {
  default_reminder_days: number[];
  default_launch_email: boolean;
  email_configured: boolean;
};

export function fetchReminderDefaults(getAccessToken: AccessTokenGetter, signal?: AbortSignal) {
  return request<ReminderDefaults>(getAccessToken, '/workspace/email-reminders', { signal });
}

export function saveReminderDefaults(
  getAccessToken: AccessTokenGetter,
  defaults: Pick<ReminderDefaults, 'default_reminder_days' | 'default_launch_email'>,
) {
  return request<ReminderDefaults>(getAccessToken, '/workspace/email-reminders', json('PUT', defaults));
}
