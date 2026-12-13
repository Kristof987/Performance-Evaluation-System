import { API_BASE_URL } from '../../config';

export type AuthMe = {
  id: number;
  username: string;
  email: string;
  system_role_id: number;
  system_role_name: string;
  permissions: string[];
  is_active: boolean;
  ai_enabled?: boolean;
  /** Business time zone; every date and time is shown in it. */
  timezone?: string;
  /** A shared demo login: AI generation, email, Excel imports and workspace changes are turned off. */
  demo_account?: boolean;
  employee: {
    id: number;
    full_name: string;
    company_role_id: number;
    company_role_name: string;
    is_active: boolean;
    profile_image_url?: string | null;
  } | null;
};

export async function fetchAuthMe(
  getAccessToken: () => Promise<string>,
  signal?: AbortSignal,
): Promise<{ status: 'linked'; user: AuthMe } | { status: 'unlinked' | 'forbidden' }> {
  const accessToken = await getAccessToken();
  const response = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });
  if (response.status === 401) return { status: 'unlinked' };
  if (response.status === 403) return { status: 'forbidden' };
  if (!response.ok) throw new Error('Could not check the Mirra account');
  return { status: 'linked', user: await response.json() as AuthMe };
}
