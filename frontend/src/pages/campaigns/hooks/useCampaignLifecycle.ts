import { useState } from 'react';
import { errorMessage } from '../../../app/errors';
import type { CampaignOperationalMetrics } from '../campaign.types';
import { campaignFeedbackFromError, type CampaignFeedback } from '../campaign-feedback';
import {
  changeCampaignLifecycle,
  changeCampaignSchedule,
  fetchCampaign,
  fetchCampaignOperationalMetrics,
  type CampaignLifecycleAction,
} from '../campaign.api';
import type { CampaignContext } from './campaign-context';
import type { useCampaignSetup } from './useCampaignSetup';

type Setup = ReturnType<typeof useCampaignSetup>;

const LIFECYCLE_DONE: Record<CampaignLifecycleAction, string> = {
  pause: 'Campaign paused.',
  resume: 'Campaign resumed.',
  review: 'Campaign moved to review.',
  close: 'Campaign closed.',
};

// Scheduling, and moving a running campaign through pause, review and close. Review and close
// first show the completion numbers and need a confirmation.
export function useCampaignLifecycle(
  ctx: CampaignContext,
  setup: Setup,
  unsavedEdit: boolean,
  closeEditor: () => void,
) {
  const { campaign, getAccessToken, routeVersion, onAuthError } = ctx;
  const [isChangingSchedule, setIsChangingSchedule] = useState(false);
  const [confirmationAction, setConfirmationAction] = useState<'review' | 'close' | null>(null);
  const [operationalMetrics, setOperationalMetrics] = useState<CampaignOperationalMetrics | null>(null);
  const [confirmationError, setConfirmationError] = useState('');
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);
  const [isChangingLifecycle, setIsChangingLifecycle] = useState(false);

  function blockSchedule(feedback: CampaignFeedback) {
    ctx.setConfigurationFeedback(feedback);
    ctx.setActionMessage('');
  }

  async function handleScheduleAction(action: 'schedule' | 'unschedule') {
    if (!campaign || !ctx.canManage || isChangingSchedule) return;
    if (unsavedEdit) {
      blockSchedule({
        kind: 'validation',
        title: 'Save your campaign details first',
        description: 'Finish or discard the open edit before changing the schedule.',
        issues: [{ message: 'Save or discard the unsaved campaign details.', section: 'dates' }],
      });
      return;
    }
    if (setup.hasGroupChanges || setup.hasRuleChanges || setup.hasMatrixChanges || setup.hasSelfChanges) {
      blockSchedule({
        kind: 'validation',
        title: action === 'schedule' ? 'Campaign isn’t ready to schedule' : 'Save setup changes first',
        description: 'Save or discard these pending changes before changing the schedule:',
        issues: [
          ...(setup.hasGroupChanges
            ? [{ message: 'Campaign groups have unsaved changes.', section: 'groups' as const }]
            : []),
          ...(setup.hasRuleChanges
            ? [{ message: 'Form assignment rules have unsaved changes.', section: 'rules' as const }]
            : []),
          ...(setup.hasSelfChanges
            ? [{ message: 'Self-evaluations have unsaved changes.', section: 'self' as const }]
            : []),
          ...(setup.hasMatrixChanges
            ? [{ message: 'Evaluation assignments have unsaved changes.', section: 'matrix' as const }]
            : []),
        ],
      });
      return;
    }
    const version = routeVersion.current;
    setIsChangingSchedule(true);
    ctx.setActionMessage('');
    ctx.setConfigurationFeedback(null);
    try {
      const updated = await changeCampaignSchedule(getAccessToken, campaign.id, action);
      if (routeVersion.current !== version) return;
      ctx.showCampaign(updated);
      ctx.setConfigurationFeedback(null);
      ctx.notify(action === 'schedule' ? 'Campaign scheduled.' : 'Campaign returned to draft.');
    } catch (error) {
      onAuthError(error);
      if (routeVersion.current === version)
        ctx.setConfigurationFeedback(
          campaignFeedbackFromError(error, action, {
            groups: setup.campaignGroups,
            rules: setup.evaluationRules,
            matrix: setup.evaluationMatrix,
            selfEvaluations: setup.selfEvaluations,
          }),
        );
    } finally {
      if (routeVersion.current === version) setIsChangingSchedule(false);
    }
  }

  function closeLifecycleConfirmation() {
    if (isChangingLifecycle) return;
    setConfirmationAction(null);
    setOperationalMetrics(null);
    setConfirmationError('');
  }

  async function openLifecycleConfirmation(action: 'review' | 'close') {
    if (
      !campaign ||
      !ctx.canManage ||
      isChangingLifecycle ||
      isLoadingMetrics ||
      campaign.status !== (action === 'review' ? 'active' : 'review')
    )
      return;
    setConfirmationAction(action);
    setOperationalMetrics(null);
    setConfirmationError('');
    setIsLoadingMetrics(true);
    const version = routeVersion.current;
    try {
      const metrics = await fetchCampaignOperationalMetrics(getAccessToken, campaign.id);
      if (routeVersion.current !== version) return;
      if (metrics.campaign_status !== campaign.status) {
        setConfirmationError('Campaign status changed. Refresh the page before trying again.');
        const refreshed = await fetchCampaign(getAccessToken, campaign.id, new AbortController().signal);
        if (routeVersion.current === version) ctx.showCampaign(refreshed);
      } else setOperationalMetrics(metrics);
    } catch (error) {
      onAuthError(error);
      if (routeVersion.current === version)
        setConfirmationError(errorMessage(error, 'Campaign completion metrics could not be loaded.'));
    } finally {
      if (routeVersion.current === version) setIsLoadingMetrics(false);
    }
  }

  function allowed(action: CampaignLifecycleAction) {
    if (!campaign) return false;
    switch (action) {
      case 'pause':
        return campaign.status === 'active' || campaign.status === 'review';
      case 'resume':
        return campaign.status === 'paused';
      case 'review':
        return (
          campaign.status === 'active' &&
          confirmationAction === action &&
          operationalMetrics !== null &&
          !confirmationError
        );
      case 'close':
        return (
          campaign.status === 'review' &&
          confirmationAction === action &&
          operationalMetrics !== null &&
          !confirmationError
        );
    }
  }

  async function handleLifecycleAction(action: CampaignLifecycleAction) {
    if (
      !campaign ||
      !ctx.canManage ||
      isChangingLifecycle ||
      isLoadingMetrics ||
      campaign.isArchived ||
      !allowed(action)
    )
      return;
    const version = routeVersion.current;
    setIsChangingLifecycle(true);
    ctx.setActionMessage('');
    try {
      const updated = await changeCampaignLifecycle(getAccessToken, campaign.id, action);
      if (routeVersion.current !== version) return;
      ctx.showCampaign(updated);
      setConfirmationAction(null);
      setOperationalMetrics(null);
      setConfirmationError('');
      closeEditor();
      ctx.setConfigurationFeedback(null);
      ctx.notify(LIFECYCLE_DONE[action]);
    } catch (error) {
      onAuthError(error);
      if (routeVersion.current === version) {
        const message = errorMessage(error, 'Campaign status could not be updated.');
        if (confirmationAction) setConfirmationError(message);
        else ctx.setActionMessage(message);
      }
    } finally {
      if (routeVersion.current === version) {
        try {
          const refreshed = await fetchCampaign(getAccessToken, campaign.id, new AbortController().signal);
          if (routeVersion.current === version) {
            ctx.showCampaign(refreshed);
            if (refreshed.status !== campaign.status) {
              setConfirmationAction(null);
              setOperationalMetrics(null);
            }
          }
        } catch (error) {
          onAuthError(error);
          if (routeVersion.current === version)
            ctx.toast.warning('The campaign status couldn’t refresh. Reload for the latest status.');
        }
        if (routeVersion.current === version) setIsChangingLifecycle(false);
      }
    }
  }

  return {
    isChangingSchedule,
    confirmationAction,
    operationalMetrics,
    confirmationError,
    isLoadingMetrics,
    isChangingLifecycle,
    handleScheduleAction,
    openLifecycleConfirmation,
    closeLifecycleConfirmation,
    handleLifecycleAction,
  };
}
