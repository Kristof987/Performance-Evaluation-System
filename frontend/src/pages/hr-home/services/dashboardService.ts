import { apiRequest, type AccessTokenGetter } from '../../../auth/authenticated-api';
import type { DashboardResponse } from '../hrHome.types';

export function fetchDashboard(getAccessToken: AccessTokenGetter, campaignId?: number, signal?: AbortSignal) {
  return apiRequest<DashboardResponse>(
    getAccessToken,
    `/dashboard${campaignId === undefined ? '' : `?campaign_id=${campaignId}`}`,
    { signal, fallback: 'The dashboard could not be loaded.' },
  );
}
