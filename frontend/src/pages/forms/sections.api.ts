import { apiRequest, type AccessTokenGetter } from '../../auth/authenticated-api';

export type Section = {
  id: number;
  name: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
};

const request = <T,>(getAccessToken: AccessTokenGetter, path: string, init: RequestInit & { json?: unknown } = {}) =>
  apiRequest<T>(getAccessToken, `/sections${path}`, { fallback: 'Sections could not be saved.', ...init });

export function fetchSections(getAccessToken: AccessTokenGetter, signal?: AbortSignal) {
  return request<Section[]>(getAccessToken, '?include_archived=true', { signal });
}

export function saveSection(getAccessToken: AccessTokenGetter, sectionId: number | null, name: string) {
  return request<Section>(getAccessToken, sectionId === null ? '' : `/${sectionId}`, {
    method: sectionId === null ? 'POST' : 'PUT',
    json: { name },
  });
}

export function setSectionArchived(getAccessToken: AccessTokenGetter, sectionId: number, archived: boolean) {
  return request<Section>(getAccessToken, `/${sectionId}/${archived ? 'archive' : 'restore'}`, { method: 'POST' });
}
