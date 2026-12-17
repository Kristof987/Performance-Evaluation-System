import { useRef, useState, type FormEvent } from 'react';
import { useApiResource } from '../../../app/useApiResource';
import { useNavigate } from 'react-router';
import type { CampaignFormValues, CampaignStatusFilter, UpdateCampaignField } from '../campaign.types';
import { emptyCampaignForm, validateCampaignTimes } from '../campaign.utils';
import { createCampaign, fetchCampaigns } from '../campaign.api';
import { formatUserName } from '../../layout/sidebar-user';
import { useAppAuth } from '../../../auth/useAppAuth';
import { ApiAccessError } from '../../../auth/authenticated-api';
import { useToast } from '../../../components/feedback/feedback-context';
import { errorMessage } from '../../../app/errors';

export function useCampaigns() {
  const navigate = useNavigate();
  const { state, retryAuth0, getAccessToken: getAccessTokenSilently } = useAppAuth();
  const user = state.status === 'authenticated' && state.mode === 'auth0' ? state.user : null;
  const canManageCampaigns = user?.permissions.includes('campaigns.manage') ?? false;
  const loaded = useApiResource(
    (signal) =>
      fetchCampaigns(getAccessTokenSilently, signal).catch((error: unknown) => {
        if (error instanceof ApiAccessError) retryAuth0();
        throw error;
      }),
    [],
    'Campaigns could not be loaded.',
  );
  const campaignList = loaded.data ?? [];
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CampaignStatusFilter>('All statuses');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [form, setForm] = useState<CampaignFormValues>(emptyCampaignForm);
  const [createMessage, setCreateMessage] = useState('');
  const toast = useToast();
  const [isSavingCampaign, setIsSavingCampaign] = useState(false);
  const saving = useRef(false);
  const filteredCampaigns = campaignList.filter(
    (campaign) =>
      campaign.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) &&
      (statusFilter === 'Archived'
        ? campaign.isArchived
        : !campaign.isArchived && (statusFilter === 'All statuses' || campaign.status === statusFilter)),
  );
  const summaryCampaigns = campaignList.filter((campaign) =>
    statusFilter === 'Archived' ? campaign.isArchived : !campaign.isArchived,
  );

  const updateForm: UpdateCampaignField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setCreateMessage('');
  };
  function openCreate() {
    if (!canManageCampaigns) return;
    setCreateMessage('');
    setIsCreateOpen(true);
  }
  function closeCreate() {
    if (saving.current) return;
    setIsCreateOpen(false);
    setForm(emptyCampaignForm);
    setCreateMessage('');
  }
  async function handleCreateCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !canManageCampaigns) {
      setCreateMessage('You do not have permission to create campaigns.');
      return;
    }
    const validation = validateCampaignTimes(form);
    if (validation) {
      setCreateMessage(validation);
      return;
    }
    saving.current = true;
    setIsSavingCampaign(true);
    setCreateMessage('');
    try {
      const saved = await createCampaign(getAccessTokenSilently, form);
      loaded.setData([saved, ...campaignList]);
      setIsCreateOpen(false);
      setForm(emptyCampaignForm);
      toast.success(`“${saved.name}” created as a draft`);
      navigate(`/campaigns/${saved.id}`);
    } catch (error) {
      if (error instanceof ApiAccessError) retryAuth0();
      setCreateMessage(errorMessage(error, 'Campaign could not be saved.'));
    } finally {
      saving.current = false;
      setIsSavingCampaign(false);
    }
  }
  return {
    campaignList,
    summaryCampaigns,
    filteredCampaigns,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    isCampaignsLoading: loaded.loading,
    campaignsError: loaded.error,
    isCreateOpen,
    form,
    createMessage,
    isSavingCampaign,
    canManageCampaigns,
    createdByName: user ? formatUserName(user.username) : 'User',
    updateForm,
    openCreate,
    closeCreate,
    handleCreateCampaign,
  };
}
