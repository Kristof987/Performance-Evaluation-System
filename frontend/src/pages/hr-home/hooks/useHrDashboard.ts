import { useState } from 'react';
import { useAppAuth } from '../../../auth/useAppAuth';
import { ApiAccessError } from '../../../auth/authenticated-api';
import { useApiResource } from '../../../app/useApiResource';
import { fetchDashboard } from '../services/dashboardService';

export function useHrDashboard() {
  const { getAccessToken, retryAuth0 } = useAppAuth();
  // Undefined lets the server pick the campaign to show first.
  const [requestedCampaignId, selectCampaign] = useState<number | undefined>(undefined);
  const { data, error, loading } = useApiResource(
    (signal) =>
      fetchDashboard(getAccessToken, requestedCampaignId, signal).catch((cause: unknown) => {
        if (cause instanceof ApiAccessError) retryAuth0();
        throw cause;
      }),
    [requestedCampaignId],
    'Dashboard could not be loaded.',
    true,
  );
  const campaigns = data?.campaigns ?? [];

  return {
    campaigns,
    currentDate: data?.current_date ?? null,
    selectedCampaign: campaigns.find((campaign) => campaign.id === data?.selected_campaign_id) ?? null,
    metrics: data?.metrics ?? null,
    participants: data?.participants ?? [],
    upcomingDeadlines: data?.upcoming_deadlines ?? [],
    isLoading: loading,
    error,
    selectCampaign,
  };
}
