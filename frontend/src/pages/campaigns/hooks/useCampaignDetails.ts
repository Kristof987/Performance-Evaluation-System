import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAppAuth } from '../../../auth/useAppAuth';
import { ApiAccessError } from '../../../auth/authenticated-api';
import { errorMessage } from '../../../app/errors';
import { useToast } from '../../../components/feedback/feedback-context';
import type { Campaign, CampaignFormValues, UpdateCampaignField } from '../campaign.types';
import type { CampaignFeedback } from '../campaign-feedback';
import {
  areCampaignFormsEqual,
  emptyCampaignForm,
  getCampaignForm,
  getCampaignValidationError,
} from '../campaign.utils';
import {
  fetchCampaign,
  fetchCampaignEvaluationMatrix,
  fetchCampaignEvaluationRules,
  fetchCampaignGroups,
  fetchCampaignSelfEvaluations,
  updateCampaign,
} from '../campaign.api';
import type { CampaignContext } from './campaign-context';
import { useCampaignSetup } from './useCampaignSetup';
import { useCampaignLifecycle } from './useCampaignLifecycle';
import { useCampaignArchive } from './useCampaignArchive';

// One campaign's page. The page is mounted again for every campaign id, so state starts fresh.
export function useCampaignDetails(id: string | undefined) {
  const { state, retryAuth0, getAccessToken } = useAppAuth();
  const canManage =
    state.status === 'authenticated' && state.mode === 'auth0' && state.user.permissions.includes('campaigns.manage');
  const toast = useToast();
  const routeVersion = useRef(0);

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [form, setForm] = useState<CampaignFormValues>(emptyCampaignForm);
  const [isCampaignLoading, setIsCampaignLoading] = useState(id !== undefined);
  const [campaignError, setCampaignError] = useState(id === undefined ? 'Campaign not found.' : '');
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSavingCampaign, setIsSavingCampaign] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [configurationFeedback, setConfigurationFeedback] = useState<CampaignFeedback | null>(null);
  const saving = useRef(false);

  // The auth provider hands out a new retry function on every render; loading must not restart because of it.
  const retry = useRef(retryAuth0);
  useEffect(() => {
    retry.current = retryAuth0;
  });
  const onAuthError = useCallback((error: unknown) => {
    if (error instanceof ApiAccessError) retry.current();
  }, []);

  // Finished actions get a toast; autosaves don't, their sections already say "Saved automatically".
  // A save that sent the campaign back to Draft gets a lasting warning.
  const notify = useCallback(
    (message: string) => {
      const text = message.replace(/\.$/, '');
      if (/returned to Draft/.test(message)) toast.warning(message);
      else if (!/saved automatically$/.test(text)) toast.success(text);
    },
    [toast],
  );

  function showCampaign(next: Campaign) {
    setCampaign(next);
    setForm(getCampaignForm(next));
  }

  const ctx: CampaignContext = {
    id,
    campaign,
    canManage,
    getAccessToken,
    routeVersion,
    onAuthError,
    notify,
    toast,
    setCampaign,
    showCampaign,
    setActionMessage,
    setConfigurationFeedback,
  };
  const setup = useCampaignSetup(ctx);
  const { internal, ...setupView } = setup;
  const { load } = internal;
  const hasEditChanges = campaign !== null && !areCampaignFormsEqual(form, getCampaignForm(campaign));
  const lifecycle = useCampaignLifecycle(ctx, setup, hasEditChanges && isEditOpen, () => setIsEditOpen(false));
  const archive = useCampaignArchive(ctx, setCampaignError);

  useEffect(() => {
    if (id === undefined) return;
    const controller = new AbortController();
    const version = ++routeVersion.current;
    Promise.all([
      fetchCampaign(getAccessToken, id, controller.signal),
      fetchCampaignGroups(getAccessToken, id, controller.signal),
      fetchCampaignEvaluationRules(getAccessToken, id, controller.signal),
      fetchCampaignEvaluationMatrix(getAccessToken, id, controller.signal),
      fetchCampaignSelfEvaluations(getAccessToken, id, controller.signal),
    ])
      .then(([loaded, groups, rules, matrix, self]) => {
        if (controller.signal.aborted) return;
        setCampaign(loaded);
        setForm(getCampaignForm(loaded));
        load(groups, rules, matrix, self);
      })
      .catch((error: unknown) => {
        onAuthError(error);
        if (!controller.signal.aborted)
          setCampaignError(error instanceof ApiAccessError ? error.message : 'Campaign could not be loaded.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsCampaignLoading(false);
      });
    return () => {
      controller.abort();
      if (routeVersion.current === version) routeVersion.current++;
    };
  }, [id, getAccessToken, load, onAuthError]);

  const updateForm: UpdateCampaignField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setSaveMessage('');
  };

  function openEdit() {
    if (!campaign || !canManage || campaign.isArchived || !['draft', 'scheduled', 'active'].includes(campaign.status))
      return;
    setForm(getCampaignForm(campaign));
    setSaveMessage('');
    setIsEditOpen(true);
  }

  function closeEdit() {
    if (saving.current) return;
    setIsEditOpen(false);
    setSaveMessage('');
    if (campaign) setForm(getCampaignForm(campaign));
  }

  async function handleUpdateCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!campaign || saving.current || !hasEditChanges || !canManage || campaign.status === 'closed') return;
    const validation = getCampaignValidationError(form, campaign);
    if (validation) {
      setSaveMessage(validation);
      return;
    }
    const version = routeVersion.current;
    saving.current = true;
    setIsSavingCampaign(true);
    setSaveMessage('');
    try {
      const saved = await updateCampaign(getAccessToken, campaign, form);
      if (routeVersion.current !== version) return;
      if (saved.issuedFormsCount > campaign.issuedFormsCount || saved.status !== campaign.status)
        internal.clearMatrix();
      showCampaign(saved);
      setIsEditOpen(false);
      notify('Campaign details saved');
      setConfigurationFeedback(null);
      try {
        await internal.refreshSetup(campaign.id, ['matrix', 'self'], version);
      } catch (error) {
        internal.refreshFailed(
          error,
          version,
          toast.warning,
          'Campaign updated, but assignments couldn’t refresh. Reload to see their current status.',
        );
      }
    } catch (error) {
      onAuthError(error);
      if (routeVersion.current === version) setSaveMessage(errorMessage(error, 'Campaign could not be updated.'));
    } finally {
      if (routeVersion.current === version) {
        saving.current = false;
        setIsSavingCampaign(false);
      }
    }
  }

  return {
    canManageCampaigns: canManage,
    campaign,
    form,
    isEditOpen,
    isCampaignLoading,
    isSavingCampaign,
    campaignError,
    saveMessage,
    actionMessage,
    configurationFeedback: campaign?.id === id ? configurationFeedback : null,
    hasEditChanges,
    updateForm,
    openEdit,
    closeEdit,
    handleUpdateCampaign,
    ...setupView,
    ...lifecycle,
    ...archive,
  };
}
