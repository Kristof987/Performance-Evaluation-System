import { apiRequest, type AccessTokenGetter } from '../../auth/authenticated-api';

export type SettingsGroup = {
  id: number;
  name: string;
  description: string | null;
  member_count: number;
};

export type AccountSettingsProfile = {
  id: number;
  username: string;
  full_name: string | null;
  email: string;
  company_role: string | null;
  system_role: string | null;
  groups: SettingsGroup[];
  is_active: boolean;
  last_login: string | null;
  profile_image_url?: string | null;
};

export function fetchAccountSettingsProfile(getAccessToken: AccessTokenGetter, signal: AbortSignal) {
  return apiRequest<AccountSettingsProfile>(getAccessToken, '/me/account-settings/profile', {
    signal,
    fallback: 'Account profile could not be loaded.',
  });
}

export type SecuritySettings = {
  sign_in_method: 'auth0';
  identity_provider: string;
  password_reset_available: boolean;
  last_login: string | null;
  timezone: string;
};

const settingsRequest = <T>(
  getAccessToken: AccessTokenGetter,
  path: string,
  init: RequestInit & { json?: unknown } = {},
) => apiRequest<T>(getAccessToken, path, { fallback: 'Settings request failed. Try again.', ...init });

export function fetchSecuritySettings(getAccessToken: AccessTokenGetter, signal: AbortSignal) {
  return settingsRequest<SecuritySettings>(getAccessToken, '/me/security', { signal });
}

export function requestPasswordReset(getAccessToken: AccessTokenGetter) {
  return settingsRequest<{ message: string }>(getAccessToken, '/me/security/password-reset', { method: 'POST' });
}

export type Preferences = {
  theme: 'system' | 'light' | 'dark';
  language: 'en' | 'hu';
  date_format: 'locale' | 'iso';
};

export const defaultPreferences: Preferences = {
  theme: 'system',
  language: 'en',
  date_format: 'locale',
};

export function fetchPreferences(getAccessToken: AccessTokenGetter, signal: AbortSignal) {
  return settingsRequest<Preferences>(getAccessToken, '/me/preferences', { signal });
}

export function patchPreferences(
  getAccessToken: AccessTokenGetter,
  changes: Partial<Preferences>,
  signal?: AbortSignal,
) {
  return settingsRequest<Preferences>(getAccessToken, '/me/preferences', { method: 'PATCH', json: changes, signal });
}

export const PROFILE_PHOTO_TYPES = ['image/jpeg', 'image/png'];
export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export function uploadProfilePhoto(getAccessToken: AccessTokenGetter, file: File) {
  const body = new FormData();
  body.append('file', file);
  return settingsRequest<{ profile_image_url: string | null }>(getAccessToken, '/me/profile-photo', {
    method: 'PUT',
    body,
  });
}

export function deleteProfilePhoto(getAccessToken: AccessTokenGetter) {
  return settingsRequest<{ profile_image_url: string | null }>(getAccessToken, '/me/profile-photo', {
    method: 'DELETE',
  });
}
