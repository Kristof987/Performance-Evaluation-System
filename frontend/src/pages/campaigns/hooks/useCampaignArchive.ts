import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiRequestError } from '../../../auth/authenticated-api';
import { errorMessage } from '../../../app/errors';
import type { Campaign, CampaignDeletionEligibility } from '../campaign.types';
import {
  changeCampaignArchive,
  deleteCampaign,
  fetchCampaign,
  fetchCampaignDeletionEligibility,
} from '../campaign.api';
import type { CampaignContext } from './campaign-context';

type Action = 'archive' | 'unarchive' | 'delete';
type Eligibility = { key: string; value: CampaignDeletionEligibility | null; error: string };

const deletable = (campaign: Campaign) => campaign.status === 'draft' || campaign.status === 'scheduled';

// Archiving a finished or paused campaign, and deleting one that never started. The server decides
// whether a campaign can still be deleted, so that is checked again right before deleting.
export function useCampaignArchive(ctx: CampaignContext, setCampaignError: (message: string) => void) {
  const { campaign, getAccessToken, routeVersion, onAuthError } = ctx;
  const navigate = useNavigate();
  const [destructiveAction, setDestructiveAction] = useState<Action | null>(null);
  const [destructiveError, setDestructiveError] = useState('');
  const [isChangingArchive, setIsChangingArchive] = useState(false);
  const pending = useRef(false);

  const eligibilityKey = campaign && deletable(campaign) ? `${campaign.id}:${campaign.status}` : null;
  const [eligibility, setEligibility] = useState<Eligibility | null>(null);
  const current = eligibilityKey !== null && eligibility?.key === eligibilityKey ? eligibility : null;
  const deletionEligibility = current?.value ?? null;

  useEffect(() => {
    if (eligibilityKey === null) return;
    let cancelled = false;
    fetchCampaignDeletionEligibility(getAccessToken, eligibilityKey.split(':')[0])
      .then((value) => {
        if (!cancelled) setEligibility({ key: eligibilityKey, value, error: '' });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        onAuthError(error);
        setEligibility({
          key: eligibilityKey,
          value: null,
          error: errorMessage(error, 'Deletion eligibility could not be loaded.'),
        });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligibilityKey, getAccessToken]);

  function storeEligibility(value: CampaignDeletionEligibility) {
    if (eligibilityKey !== null) setEligibility({ key: eligibilityKey, value, error: '' });
  }

  function possible(action: Action) {
    if (!campaign || !ctx.canManage || pending.current) return false;
    if (action === 'delete') return deletable(campaign) && Boolean(deletionEligibility?.can_delete);
    return (
      (campaign.status === 'paused' || campaign.status === 'closed') && campaign.isArchived === (action === 'unarchive')
    );
  }

  async function openDestructiveConfirmation(action: Action) {
    if (!campaign || !possible(action)) return;
    setDestructiveError('');
    ctx.setActionMessage('');
    if (action === 'delete') {
      pending.current = true;
      setIsChangingArchive(true);
      const version = routeVersion.current;
      try {
        const latest = await fetchCampaignDeletionEligibility(getAccessToken, campaign.id);
        if (routeVersion.current !== version) return;
        storeEligibility(latest);
        if (!latest.can_delete) {
          ctx.setActionMessage(latest.reason ?? 'This campaign is not eligible for deletion.');
          return;
        }
      } catch (error) {
        onAuthError(error);
        if (routeVersion.current === version)
          ctx.setActionMessage(errorMessage(error, 'Deletion eligibility could not be loaded.'));
        return;
      } finally {
        if (routeVersion.current === version) {
          pending.current = false;
          setIsChangingArchive(false);
        }
      }
    }
    setDestructiveAction(action);
  }

  function closeDestructiveConfirmation() {
    if (pending.current) return;
    setDestructiveAction(null);
    setDestructiveError('');
  }

  async function refreshCampaign(version: number) {
    if (!campaign) return null;
    const refreshed = await fetchCampaign(getAccessToken, campaign.id, new AbortController().signal);
    if (routeVersion.current !== version) return null;
    ctx.showCampaign(refreshed);
    return refreshed;
  }

  async function handleDestructiveAction() {
    if (!campaign || !destructiveAction || !possible(destructiveAction)) return;
    const action = destructiveAction;
    const version = routeVersion.current;
    pending.current = true;
    setIsChangingArchive(true);
    setDestructiveError('');
    try {
      if (action === 'delete') {
        const latest = await fetchCampaignDeletionEligibility(getAccessToken, campaign.id);
        if (routeVersion.current !== version) return;
        storeEligibility(latest);
        if (!latest.can_delete) {
          setDestructiveError(latest.reason ?? 'This campaign is no longer eligible for deletion.');
          return;
        }
        await deleteCampaign(getAccessToken, campaign.id);
        if (routeVersion.current === version)
          navigate('/campaigns', { replace: true, state: { campaignDeleted: campaign.name } });
        return;
      }
      const updated = await changeCampaignArchive(getAccessToken, campaign.id, action);
      if (routeVersion.current !== version) return;
      ctx.showCampaign(updated);
      setDestructiveAction(null);
      ctx.notify(action === 'archive' ? 'Campaign archived.' : 'Campaign unarchived.');
      ctx.setConfigurationFeedback(null);
      try {
        await refreshCampaign(version);
      } catch (error) {
        onAuthError(error);
        if (routeVersion.current === version)
          ctx.toast.warning(
            'Campaign updated, but its latest details couldn’t refresh. Reload to see the latest status.',
          );
      }
    } catch (error) {
      onAuthError(error);
      if (routeVersion.current !== version) return;
      if (error instanceof ApiRequestError && error.status === 404) {
        setDestructiveAction(null);
        ctx.setCampaign(null);
        setCampaignError('Campaign not found. It may have been deleted.');
        return;
      }
      setDestructiveError(errorMessage(error, 'Campaign could not be updated.'));
      if (error instanceof ApiRequestError && error.status === 409) {
        // Someone else changed the campaign: show its current state and only keep the dialog if the action still fits.
        try {
          const refreshed = await refreshCampaign(version);
          if (!refreshed) return;
          if (action === 'delete' && deletable(refreshed)) {
            const latest = await fetchCampaignDeletionEligibility(getAccessToken, campaign.id);
            if (routeVersion.current === version)
              setEligibility({ key: `${refreshed.id}:${refreshed.status}`, value: latest, error: '' });
          } else if (
            action === 'delete' ||
            !['paused', 'closed'].includes(refreshed.status) ||
            refreshed.isArchived !== (action === 'unarchive')
          ) {
            setDestructiveAction(null);
            ctx.setActionMessage('Campaign state changed. Review its current status before trying again.');
          }
        } catch (refreshError) {
          onAuthError(refreshError);
        }
      }
    } finally {
      if (routeVersion.current === version) {
        pending.current = false;
        setIsChangingArchive(false);
      }
    }
  }

  return {
    deletionEligibility,
    eligibilityError: current?.error ?? '',
    isLoadingEligibility: eligibilityKey !== null && current === null,
    destructiveAction,
    destructiveError,
    isChangingArchive,
    openDestructiveConfirmation,
    closeDestructiveConfirmation,
    handleDestructiveAction,
  };
}
