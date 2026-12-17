import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Grid2X2, ListChecks, UserRound, UsersRound } from 'lucide-react';
import CampaignPage from './components/CampaignPage';
import CampaignValidationPanel from './components/CampaignValidationPanel';
import type { CampaignIssue, CampaignIssueSection } from './campaign-feedback';
import type { SetupSummaryItem } from './components/CampaignSetupSummary';
import CampaignDetailHeader from './components/details/CampaignDetailHeader';
import CampaignOverviewTab from './components/details/CampaignOverviewTab';
import CampaignGroupsStep from './components/details/CampaignGroupsStep';
import CampaignMatrixStep from './components/details/CampaignMatrixStep';
import CampaignQuestionnaireStep from './components/details/CampaignQuestionnaireStep';
import CampaignSelfStep from './components/details/CampaignSelfStep';
import CampaignDetailModals from './components/details/CampaignDetailModals';
import { countLabel, messageTone, type SetupFlags, type SetupSection } from './components/details/details-shared';
import { useCampaignDetails } from './hooks/useCampaignDetails';
import { matrixSelectedCount } from './matrix.utils';
import { useAppAuth } from '../../auth/useAppAuth';
import { usePageTitle } from '../../app/usePageTitle';
import { useConfirm } from '../../components/feedback/feedback-context';
import InlineMessage from '../../components/feedback/InlineMessage';
import LoadingState from '../../components/feedback/LoadingState';

const UNSAVED_TAB_CONFIRM = {
  title: 'Go to Overview with unsaved changes?',
  message: 'Your setup changes stay on this page, but they’ll be lost if you leave or reload before they’re saved.',
  confirmLabel: 'Go to Overview',
};

const SETUP_STEPS = [
  ['groups', UsersRound, 'Participants & groups'],
  ['pairs', Grid2X2, 'Evaluation assignments'],
  ['questionnaires', ListChecks, 'Questionnaire assignments'],
  ['self', UserRound, 'Self-evaluations'],
] as const;

// Every campaign gets a fresh page, so nothing from the previous one is left over.
export function CampaignDetails() {
  const { id } = useParams();
  return <CampaignDetailsPage key={id} />;
}

function CampaignDetailsPage() {
  const { id } = useParams();
  const { state, getAccessToken } = useAppAuth();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const canReadReports = state.status === 'authenticated' && state.user.permissions.includes('reports.read');
  const [activeMatrixGroupId, setActiveMatrixGroupId] = useState<number | null>(null);
  const [matrixMinimum, setMatrixMinimum] = useState('1');
  const [expandedRuleGroups, setExpandedRuleGroups] = useState<Set<number>>(() => new Set());
  const [selfExpanded, setSelfExpanded] = useState(true);
  const initializedRuleGroups = useRef<string | null>(null);
  const [confirmGroupRemoval, setConfirmGroupRemoval] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'setup' ? 'setup' : 'overview';
  const requestedSection = searchParams.get('section');
  const setupSection: SetupSection =
    requestedSection === 'questionnaires'
      ? 'questionnaires'
      : requestedSection === 'pairs'
        ? 'pairs'
        : requestedSection === 'self' || requestedSection === 'self-evaluations'
          ? 'self'
          : 'groups';
  const lastSetupSection = useRef<SetupSection>(setupSection);
  const previousTab = useRef(tab);
  const [setupTarget, setSetupTarget] = useState<CampaignIssueSection | null>(() =>
    requestedSection === 'pairs'
      ? 'matrix'
      : requestedSection === 'participants' || requestedSection === 'groups'
        ? 'groups'
        : requestedSection === 'self-evaluations'
          ? 'self'
          : null,
  );
  const details = useCampaignDetails(id);
  const {
    canManageCampaigns,
    campaign,
    isEditOpen,
    isCampaignLoading,
    campaignError,
    actionMessage,
    configurationFeedback,
    deletionEligibility,
    eligibilityError,
    isSetupPreviewLoading,
    setupPreviewError,
    campaignGroups,
    evaluationRules,
    selfEvaluations,
    selectedSelfForms,
    isSavingSelf,
    hasSelfChanges,
    handleUpdateSelfForms,
    selfMessage,
    selectedGroupIds,
    selectedMatrixAssignments,
    groupsMessage,
    rulesMessage,
    matrixSaveError,
    isSavingGroups,
    isSavingRules,
    isSavingMatrix,
    hasEditChanges,
    hasGroupChanges,
    hasRuleChanges,
    hasMatrixChanges,
    formProgress,
    matrixReadiness,
    matrixPlanningReadiness,
    isIssuingPlanned,
    openEdit,
    handleUpdateGroups,
    handleUpdateRules,
    handleUpdateMatrix,
  } = details;
  usePageTitle(campaign?.name, 'Campaigns');
  const canEdit =
    canManageCampaigns &&
    !campaign?.isArchived &&
    (campaign?.status === 'draft' || campaign?.status === 'scheduled' || campaign?.status === 'active');
  // Filling ends for good in Review, so pairs added there could never be issued.
  const fillingEnded =
    campaign?.status === 'review' || campaign?.status === 'closed' || campaign?.pausedFromStatus === 'review';
  const canPlanPairs = canManageCampaigns && !campaign?.isArchived && !fillingEnded;
  const canAssignForms = canManageCampaigns && !campaign?.isArchived && !fillingEnded;
  const removedGroupIds = campaignGroups.assignedGroupIds.filter((groupId) => !selectedGroupIds.includes(groupId));
  const setupDirty = hasGroupChanges || hasRuleChanges || hasMatrixChanges || hasSelfChanges;
  const groupSaveBlocked = hasRuleChanges || hasMatrixChanges || hasSelfChanges;
  const setupSaveBusy = isSavingGroups || isSavingMatrix || isSavingRules || isSavingSelf || isIssuingPlanned;
  const pendingChanges = setupDirty || setupSaveBusy || (isEditOpen && hasEditChanges);
  const matrixAutoSaveBlocked = hasSelfChanges || hasGroupChanges;
  const flags: SetupFlags = {
    canEdit,
    canPlanPairs,
    canAssignForms,
    fillingEnded,
    setupDirty,
    setupSaveBusy,
    groupSaveBlocked,
    matrixAutoSaveBlocked,
  };
  const validSelfForms = new Set(selfEvaluations.forms.map((item) => item.id));
  const assignedSelfCount = selfEvaluations.participants.filter((person) =>
    validSelfForms.has(selectedSelfForms[person.employeeId] ?? -1),
  ).length;
  const selectedPairs = matrixSelectedCount(selectedMatrixAssignments);
  const ruleGroupKey = evaluationRules.groups.map((group) => group.groupId).join(',');

  useEffect(() => {
    if (tab !== 'setup' || setupSection !== 'questionnaires' || !campaign || !evaluationRules.groups.length) return;
    const key = `${campaign.id}:${ruleGroupKey}`;
    if (initializedRuleGroups.current === key) return;
    const previous = initializedRuleGroups.current;
    initializedRuleGroups.current = key;
    const first = formProgress.groups.find((group) => group.missing > 0)?.groupId ?? evaluationRules.groups[0].groupId;
    setExpandedRuleGroups((current) => {
      const kept = [...current].filter((groupId) => evaluationRules.groups.some((group) => group.groupId === groupId));
      return previous?.startsWith(`${campaign.id}:`) && kept.length ? new Set(kept) : new Set([first]);
    });
  }, [tab, setupSection, campaign?.id, ruleGroupKey, formProgress.groups]);

  const previewPending = campaign?.status === 'scheduled' && (isSetupPreviewLoading || !!setupPreviewError);
  const groupNames = selectedGroupIds.map(
    (groupId) => campaignGroups.availableGroups.find((group) => group.id === groupId)?.name ?? `Group ${groupId}`,
  );
  const setupSummaryItems: SetupSummaryItem[] = [
    {
      section: 'groups',
      title: 'Groups',
      value: `${selectedGroupIds.length} ${selectedGroupIds.length === 1 ? 'group' : 'groups'} selected`,
      description: groupNames.length ? groupNames.join(', ') : 'No groups selected',
      status: hasGroupChanges
        ? 'Unsaved'
        : previewPending
          ? 'Checking'
          : selectedGroupIds.length && matrixReadiness !== 'empty'
            ? 'Complete'
            : 'Incomplete',
      tone:
        !hasGroupChanges && !previewPending && selectedGroupIds.length > 0 && matrixReadiness !== 'empty'
          ? 'complete'
          : 'neutral',
    },
    {
      section: 'pairs',
      title: 'Evaluation pairs',
      value: `${selectedPairs} ${selectedPairs === 1 ? 'pair' : 'pairs'} selected`,
      description: 'These employees evaluate each other.',
      status: hasMatrixChanges
        ? 'Unsaved'
        : previewPending
          ? 'Checking'
          : matrixPlanningReadiness === 'ready' && selectedPairs > 0
            ? 'Complete'
            : selectedPairs
              ? 'Needs review'
              : 'Not set',
      tone:
        !hasMatrixChanges && !previewPending && matrixPlanningReadiness === 'ready' && selectedPairs > 0
          ? 'complete'
          : 'neutral',
    },
    {
      section: 'questionnaires',
      title: 'Questionnaire assignments',
      value: previewPending
        ? 'Checking assignments'
        : formProgress.required
          ? `${formProgress.configured} of ${formProgress.required} configured`
          : 'No required relationships',
      description: previewPending
        ? 'Checking required role relationships.'
        : formProgress.missing
          ? `${countLabel(formProgress.missing, 'role relationship')} still ${formProgress.missing === 1 ? 'needs' : 'need'} a questionnaire.`
          : formProgress.required
            ? 'Required relationships have questionnaires.'
            : 'Unused role relationships are optional.',
      status: previewPending
        ? 'Checking'
        : formProgress.missing
          ? 'Incomplete'
          : hasRuleChanges
            ? 'Unsaved'
            : formProgress.required > 0
              ? 'Complete'
              : 'Optional',
      tone:
        !previewPending && formProgress.missing > 0
          ? 'incomplete'
          : !previewPending && !hasRuleChanges && formProgress.required > 0
            ? 'complete'
            : 'neutral',
    },
    {
      section: 'self',
      title: 'Self-evaluations',
      value: previewPending
        ? 'Checking participants'
        : `${assignedSelfCount} of ${selfEvaluations.participants.length} assigned`,
      description: 'Optional per participant.',
      status: 'Optional',
      tone: 'optional',
    },
  ];

  function changeTab(next: 'overview' | 'setup', section: SetupSection = lastSetupSection.current) {
    if (setupSaveBusy) return false;
    if (setupDirty && !groupsMessage && !matrixSaveError && !rulesMessage && !selfMessage) return false;
    if (next === tab && (next !== 'setup' || (section === setupSection && requestedSection === section))) return true;
    if (tab === 'setup' && next === 'overview' && pendingChanges) {
      void confirm(UNSAVED_TAB_CONFIRM).then((ok) => {
        if (ok) showOverview();
      });
      return false;
    }
    if (next === 'setup') lastSetupSection.current = section;
    previousTab.current = next;
    setSearchParams((current) => {
      const updated = new URLSearchParams(current);
      if (next === 'setup') {
        updated.set('tab', 'setup');
        updated.set('section', section);
      } else {
        updated.delete('tab');
        updated.delete('section');
      }
      return updated;
    });
    return true;
  }

  function openSetupSection(section: CampaignIssueSection) {
    if (section === 'dates') {
      openEdit();
      return;
    }
    if (section === 'rules') {
      const missing = formProgress.groups.find((group) => group.firstMissing);
      if (missing) setExpandedRuleGroups((current) => new Set(current).add(missing.groupId));
    }
    const destination: SetupSection = section === 'rules' ? 'questionnaires' : section === 'matrix' ? 'pairs' : section;
    if (changeTab('setup', destination)) setSetupTarget(section);
  }

  function showOverview() {
    previousTab.current = 'overview';
    setSearchParams((current) => {
      const updated = new URLSearchParams(current);
      updated.delete('tab');
      updated.delete('section');
      return updated;
    });
  }

  function confirmLeaveCampaign(event: MouseEvent<HTMLAnchorElement>) {
    if (!pendingChanges) return;
    event.preventDefault();
    const destination = event.currentTarget.getAttribute('href') ?? '/campaigns';
    void confirm({
      title: 'Leave with unsaved changes?',
      message: 'Your campaign changes haven’t been saved and will be discarded.',
      confirmLabel: 'Discard and leave',
      tone: 'danger',
    }).then((ok) => {
      if (ok) navigate(destination);
    });
  }

  useEffect(() => {
    if (previousTab.current === tab) return;
    if (previousTab.current === 'setup' && pendingChanges) {
      // Back/forward left Setup: stay there until the user decides.
      setSearchParams(
        (current) => {
          const updated = new URLSearchParams(current);
          updated.set('tab', 'setup');
          updated.set('section', lastSetupSection.current);
          return updated;
        },
        { replace: true },
      );
      void confirm(UNSAVED_TAB_CONFIRM).then((ok) => {
        if (ok) showOverview();
      });
      return;
    }
    previousTab.current = tab;
    if (tab === 'setup') lastSetupSection.current = setupSection;
  }, [tab, setupSection, pendingChanges, setSearchParams]);

  useEffect(() => {
    if (tab === 'setup') lastSetupSection.current = setupSection;
  }, [tab, setupSection]);

  // A link to a setup section scrolls to it. Checked while rendering, so the scroll target is set without an extra pass.
  const sectionRequest = `${tab}:${requestedSection}`;
  const [handledRequest, setHandledRequest] = useState(sectionRequest);
  if (handledRequest !== sectionRequest) {
    setHandledRequest(sectionRequest);
    if (
      tab === 'setup' &&
      (requestedSection === 'pairs' ||
        requestedSection === 'groups' ||
        requestedSection === 'participants' ||
        requestedSection === 'self-evaluations')
    ) {
      setSetupTarget(
        requestedSection === 'pairs' ? 'matrix' : requestedSection === 'self-evaluations' ? 'self' : 'groups',
      );
    }
  }

  useEffect(() => {
    if (tab !== 'setup' || !setupTarget || !campaign) return;
    const sectionIds: Partial<Record<CampaignIssueSection, string>> = {
      groups: 'campaign-groups',
      rules: 'campaign-form-assignment-rules',
      self: 'campaign-self-evaluations',
      matrix: 'campaign-evaluation-matrix',
    };
    const frame = requestAnimationFrame(() => {
      const section = document.getElementById(sectionIds[setupTarget] ?? '');
      section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      section?.focus({ preventScroll: true });
      setSetupTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [tab, setupTarget, campaign?.id]);

  useEffect(() => {
    if (!pendingChanges) return;
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [pendingChanges]);

  useEffect(() => {
    if (
      !canEdit ||
      !hasGroupChanges ||
      isSavingGroups ||
      isSetupPreviewLoading ||
      groupSaveBlocked ||
      groupsMessage ||
      confirmGroupRemoval
    )
      return;
    const timer = window.setTimeout(() => {
      if (removedGroupIds.length && (campaign?.status === 'draft' || campaign?.status === 'scheduled')) {
        setConfirmGroupRemoval(true);
      } else {
        void handleUpdateGroups();
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    canEdit,
    hasGroupChanges,
    isSavingGroups,
    isSetupPreviewLoading,
    groupSaveBlocked,
    groupsMessage,
    confirmGroupRemoval,
    removedGroupIds.length,
    campaign?.status,
    handleUpdateGroups,
  ]);

  useEffect(() => {
    if (
      !canPlanPairs ||
      !hasMatrixChanges ||
      matrixPlanningReadiness !== 'ready' ||
      matrixAutoSaveBlocked ||
      isSavingMatrix ||
      isSavingGroups ||
      isSavingRules ||
      isSavingSelf ||
      isIssuingPlanned ||
      isSetupPreviewLoading ||
      setupPreviewError ||
      matrixSaveError
    )
      return;
    const timer = window.setTimeout(() => {
      void handleUpdateMatrix();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    canPlanPairs,
    hasMatrixChanges,
    matrixPlanningReadiness,
    matrixAutoSaveBlocked,
    isSavingMatrix,
    isSavingGroups,
    isSavingRules,
    isSavingSelf,
    isIssuingPlanned,
    isSetupPreviewLoading,
    setupPreviewError,
    matrixSaveError,
    handleUpdateMatrix,
  ]);

  useEffect(() => {
    if (
      !canAssignForms ||
      !hasRuleChanges ||
      setupSaveBusy ||
      hasGroupChanges ||
      hasMatrixChanges ||
      isSetupPreviewLoading ||
      setupPreviewError ||
      rulesMessage
    )
      return;
    const timer = window.setTimeout(() => {
      void handleUpdateRules();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    canAssignForms,
    hasRuleChanges,
    setupSaveBusy,
    hasGroupChanges,
    hasMatrixChanges,
    isSetupPreviewLoading,
    setupPreviewError,
    rulesMessage,
    handleUpdateRules,
  ]);

  useEffect(() => {
    if (
      !canEdit ||
      !hasSelfChanges ||
      setupSaveBusy ||
      hasGroupChanges ||
      hasMatrixChanges ||
      isSetupPreviewLoading ||
      setupPreviewError ||
      selfMessage
    )
      return;
    const timer = window.setTimeout(() => {
      void handleUpdateSelfForms();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    canEdit,
    hasSelfChanges,
    setupSaveBusy,
    hasGroupChanges,
    hasMatrixChanges,
    isSetupPreviewLoading,
    setupPreviewError,
    selfMessage,
    handleUpdateSelfForms,
  ]);

  function retryGroupSave() {
    if (removedGroupIds.length && (campaign?.status === 'draft' || campaign?.status === 'scheduled')) {
      setConfirmGroupRemoval(true);
    } else {
      handleUpdateGroups();
    }
  }

  function navigateToIssue(issue: CampaignIssue) {
    if (issue.section === 'dates') {
      if (!isEditOpen) openEdit();
      return;
    }
    if (issue.section === 'rules' && issue.groupId) {
      const groupId = issue.groupId;
      setExpandedRuleGroups((current) => new Set(current).add(groupId));
    }
    if (issue.section) openSetupSection(issue.section);
  }

  function toggleRuleGroup(groupId: number) {
    setExpandedRuleGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }

  if (isCampaignLoading) {
    return (
      <CampaignPage>
        <div className="campaign-view">
          <LoadingState variant="page" label="Loading campaign" />
        </div>
      </CampaignPage>
    );
  }

  if (campaign === null) {
    return (
      <CampaignPage>
        <div className="campaign-view">
          <p>{campaignError || 'Campaign not found.'}</p>
        </div>
      </CampaignPage>
    );
  }

  return (
    <CampaignPage>
      <div className="campaign-view campaign-detail-view">
        <CampaignDetailHeader campaign={campaign} details={details} canEdit={canEdit} onLeave={confirmLeaveCampaign} />

        <nav className="campaign-detail-tabs" aria-label="Campaign detail views">
          <button
            type="button"
            className={tab === 'overview' ? 'active' : ''}
            aria-current={tab === 'overview' ? 'page' : undefined}
            onClick={() => changeTab('overview')}
          >
            Overview
          </button>
          <button
            type="button"
            className={tab === 'setup' ? 'active' : ''}
            aria-current={tab === 'setup' ? 'page' : undefined}
            onClick={() => changeTab('setup')}
          >
            Setup &amp; Assignments
          </button>
        </nav>

        {actionMessage !== '' && (
          <InlineMessage tone={messageTone(actionMessage)} className="campaign-inline-message">
            {actionMessage}
          </InlineMessage>
        )}
        {configurationFeedback && (
          <CampaignValidationPanel feedback={configurationFeedback} onNavigate={navigateToIssue} />
        )}
        {canManageCampaigns &&
          (campaign.status === 'draft' || campaign.status === 'scheduled') &&
          (eligibilityError ||
            (deletionEligibility && !deletionEligibility.can_delete && deletionEligibility.reason)) && (
            <InlineMessage tone={eligibilityError ? 'error' : 'info'} className="campaign-inline-message">
              {eligibilityError || deletionEligibility?.reason}
            </InlineMessage>
          )}

        {tab === 'overview' && (
          <CampaignOverviewTab
            campaign={campaign}
            getAccessToken={getAccessToken}
            canReadReports={canReadReports}
            summary={setupSummaryItems}
            onOpenSection={(section) =>
              openSetupSection(section === 'pairs' ? 'matrix' : section === 'questionnaires' ? 'rules' : section)
            }
            onLeave={confirmLeaveCampaign}
          />
        )}

        {tab === 'setup' && (
          <div className="campaign-setup-workspace">
            <nav className="campaign-setup-nav" aria-label="Setup sections">
              {SETUP_STEPS.map(([section, Icon, label]) => {
                const complete = setupSummaryItems.find((item) => item.section === section)?.tone === 'complete';
                return (
                  <button
                    key={section}
                    type="button"
                    className={setupSection === section ? 'active' : complete ? 'complete' : ''}
                    aria-current={setupSection === section ? 'step' : undefined}
                    onClick={() => changeTab('setup', section)}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <strong>{label}</strong>
                  </button>
                );
              })}
            </nav>
            {setupPreviewError && (
              <InlineMessage tone="error" className="campaign-inline-message">
                {setupPreviewError}
              </InlineMessage>
            )}
            {setupSection === 'groups' && (
              <CampaignGroupsStep
                campaign={campaign}
                details={details}
                flags={flags}
                getAccessToken={getAccessToken}
                onRetrySave={retryGroupSave}
                onContinue={() => changeTab('setup', 'pairs')}
              />
            )}
            {setupSection === 'pairs' && (
              <CampaignMatrixStep
                campaign={campaign}
                details={details}
                flags={flags}
                activeGroupId={activeMatrixGroupId}
                onActiveGroupChange={setActiveMatrixGroupId}
                minimum={matrixMinimum}
                onMinimumChange={setMatrixMinimum}
                onConfigureQuestionnaires={() => openSetupSection('rules')}
                onConfigureSelf={() => openSetupSection('self')}
              />
            )}
            {setupSection === 'questionnaires' && (
              <CampaignQuestionnaireStep
                campaign={campaign}
                details={details}
                flags={flags}
                expandedGroups={expandedRuleGroups}
                onToggleGroup={toggleRuleGroup}
                onOpenPairs={() => changeTab('setup', 'pairs')}
                onOpenSelf={() => changeTab('setup', 'self')}
              />
            )}
            {setupSection === 'self' && (
              <CampaignSelfStep
                campaign={campaign}
                details={details}
                flags={flags}
                assignedCount={assignedSelfCount}
                expanded={selfExpanded}
                onToggleExpanded={() => setSelfExpanded((open) => !open)}
              />
            )}
          </div>
        )}
      </div>

      <CampaignDetailModals
        campaign={campaign}
        details={details}
        canEdit={canEdit}
        removedGroupIds={removedGroupIds}
        groupRemovalOpen={confirmGroupRemoval}
        onGroupRemovalClosed={() => setConfirmGroupRemoval(false)}
      />
    </CampaignPage>
  );
}
