import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../../app/errors';
import type {
  Campaign,
  CampaignEvaluationMatrix,
  CampaignEvaluationRules,
  CampaignGroups,
  CampaignSelfEvaluations,
} from '../campaign.types';
import {
  clearMatrixPairs,
  generateMatrixPairs,
  matrixDirty,
  matrixGroupWithSelfLocks,
  matrixKey,
  selectMatrixPairs,
  synchronizeSelfPair,
  toggleMatrixPair,
} from '../matrix.utils';
import { getFormAssignmentProgress, getMatrixReadiness } from '../campaign-readiness';
import { selfFormMap, selfFormsDirty } from '../self-evaluations';
import {
  fetchCampaign,
  fetchCampaignEvaluationMatrix,
  fetchCampaignEvaluationRules,
  fetchCampaignSelfEvaluations,
  fetchCampaignSetupPreview,
  issueCampaignPlannedEvaluations,
  updateCampaignEvaluationMatrix,
  updateCampaignEvaluationRules,
  updateCampaignGroups,
  updateCampaignSelfEvaluations,
} from '../campaign.api';
import {
  matrixAssignmentMap,
  ruleFormMap,
  ruleKey,
  sameIds,
  sameRuleForms,
  type CampaignContext,
} from './campaign-context';

type SetupPart = 'campaign' | 'rules' | 'matrix' | 'self';

const noRules: CampaignEvaluationRules = { forms: [], groups: [] };
const noMatrix: CampaignEvaluationMatrix = { groups: [] };
const noSelf: CampaignSelfEvaluations = { forms: [], participants: [] };

const returnedToDraft = (before: Campaign, after: Campaign | null) =>
  before.status === 'scheduled' && after?.status === 'draft';

// Groups, questionnaire rules, the evaluation matrix and self-evaluations of one campaign. Each part
// is edited locally and saved on its own; a scheduled campaign previews the setup of the selected groups.
export function useCampaignSetup(ctx: CampaignContext) {
  const { id, campaign, getAccessToken, routeVersion, onAuthError, notify } = ctx;
  const [campaignGroups, setCampaignGroups] = useState<CampaignGroups>({ availableGroups: [], assignedGroupIds: [] });
  const [evaluationRules, setEvaluationRules] = useState(noRules);
  const [evaluationMatrix, setEvaluationMatrix] = useState(noMatrix);
  const [selfEvaluations, setSelfEvaluations] = useState(noSelf);
  // What the server has; a scheduled campaign compares the preview against these.
  const [savedRules, setSavedRules] = useState(noRules);
  const [savedMatrix, setSavedMatrix] = useState(noMatrix);
  const [savedSelf, setSavedSelf] = useState(noSelf);

  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [selectedRuleFormIds, setSelectedRuleFormIds] = useState<Record<string, number | null>>({});
  const [selectedMatrixAssignments, setSelectedMatrixAssignments] = useState<Record<string, boolean>>({});
  const [selectedSelfForms, setSelectedSelfForms] = useState<Record<number, number | null>>({});
  const [activeRuleKey, setActiveRuleKey] = useState<string | null>(null);

  const [groupsMessage, setGroupsMessage] = useState('');
  const [rulesMessage, setRulesMessage] = useState('');
  const [selfMessage, setSelfMessage] = useState('');
  const [matrixMessage, setMatrixMessage] = useState('');
  const [matrixSaveError, setMatrixSaveError] = useState('');
  const [issuanceMessage, setIssuanceMessage] = useState('');
  const [isSavingGroups, setIsSavingGroups] = useState(false);
  const [isSavingRules, setIsSavingRules] = useState(false);
  const [isSavingSelf, setIsSavingSelf] = useState(false);
  const [isSavingMatrix, setIsSavingMatrix] = useState(false);
  const [isIssuingPlanned, setIsIssuingPlanned] = useState(false);
  const busy = isSavingRules || isSavingSelf || isSavingMatrix || isSavingGroups || isIssuingPlanned;

  const scheduled = campaign?.status === 'scheduled';
  const previewKey = campaign && scheduled ? `${campaign.id}:${selectedGroupIds.join(',')}` : null;
  const [preview, setPreview] = useState<{ key: string; error: string } | null>(null);
  const isSetupPreviewLoading = previewKey !== null && preview?.key !== previewKey;
  const setupPreviewError = preview?.key === previewKey ? preview.error : '';

  const load = useCallback(
    (
      groups: CampaignGroups,
      rules: CampaignEvaluationRules,
      matrix: CampaignEvaluationMatrix,
      self: CampaignSelfEvaluations,
    ) => {
      setCampaignGroups(groups);
      setSelectedGroupIds(groups.assignedGroupIds);
      setEvaluationRules(rules);
      setSavedRules(rules);
      setSelectedRuleFormIds(ruleFormMap(rules));
      setEvaluationMatrix(matrix);
      setSavedMatrix(matrix);
      setSelectedMatrixAssignments(matrixAssignmentMap(matrix));
      setSelfEvaluations(self);
      setSavedSelf(self);
      setSelectedSelfForms(selfFormMap(self));
    },
    [],
  );

  useEffect(() => {
    if (!previewKey || !campaign) return;
    const controller = new AbortController();
    const version = routeVersion.current;
    fetchCampaignSetupPreview(getAccessToken, campaign.id, selectedGroupIds, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted || routeVersion.current !== version) return;
        setEvaluationRules(loaded.rules);
        setSelfEvaluations(loaded.selfEvaluations);
        setEvaluationMatrix(loaded.matrix);
        const rules = ruleFormMap(loaded.rules);
        setSelectedRuleFormIds((current) => ({ ...rules, ...current }));
        const self = selfFormMap(loaded.selfEvaluations);
        setSelectedSelfForms((current) => ({ ...self, ...current }));
        const matrix = matrixAssignmentMap(loaded.matrix);
        setSelectedMatrixAssignments((current) => ({ ...matrix, ...current }));
        setPreview({ key: previewKey, error: '' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || routeVersion.current !== version) return;
        onAuthError(error);
        setPreview({ key: previewKey, error: errorMessage(error, 'Selected group setup could not be loaded.') });
      });
    return () => controller.abort();
    // previewKey stands for the campaign and the selected groups.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, getAccessToken]);

  const hasGroupChanges = !sameIds(selectedGroupIds, campaignGroups.assignedGroupIds);
  // A scheduled campaign only compares the groups that are selected now.
  const inSelectedGroups = <T>(values: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(values).filter(([key]) => selectedGroupIds.includes(Number(key.split(':')[0]))));
  const hasRuleChanges = scheduled
    ? !sameRuleForms(inSelectedGroups(selectedRuleFormIds), inSelectedGroups(ruleFormMap(savedRules)))
    : !sameRuleForms(selectedRuleFormIds, ruleFormMap(evaluationRules));
  const hasMatrixChanges = scheduled
    ? matrixDirty(inSelectedGroups(selectedMatrixAssignments), inSelectedGroups(matrixAssignmentMap(savedMatrix)))
    : matrixDirty(selectedMatrixAssignments, matrixAssignmentMap(evaluationMatrix));
  const hasSelfChanges = selfFormsDirty(scheduled ? savedSelf : selfEvaluations, selectedSelfForms);
  const formProgress = getFormAssignmentProgress(evaluationRules, selectedRuleFormIds);
  const matrixReadiness = getMatrixReadiness(formProgress, !scheduled && hasGroupChanges, !scheduled && hasRuleChanges);
  const matrixPlanningReadiness =
    !selectedGroupIds.length || (!scheduled && hasGroupChanges)
      ? 'groups'
      : evaluationMatrix.groups.every((group) => group.employees.length === 0)
        ? 'empty'
        : 'ready';

  // Marks a save busy, clears its message and shows the error there; nothing is applied after leaving the campaign.
  async function runSetupAction(
    setBusy: (busy: boolean) => void,
    setMessage: (message: string) => void,
    fallback: string,
    action: (version: number) => Promise<void>,
  ) {
    const version = routeVersion.current;
    setBusy(true);
    setMessage('');
    try {
      await action(version);
    } catch (error) {
      onAuthError(error);
      if (routeVersion.current === version) setMessage(errorMessage(error, fallback));
    } finally {
      if (routeVersion.current === version) setBusy(false);
    }
  }

  // Reloads the parts a save changed on the server and makes them the saved state.
  // Returns the campaign, or null when the user has moved on.
  async function refreshSetup(campaignId: string, parts: SetupPart[], version: number): Promise<Campaign | null> {
    const signal = new AbortController().signal;
    const [loadedCampaign, rules, matrix, self] = await Promise.all([
      parts.includes('campaign') ? fetchCampaign(getAccessToken, campaignId, signal) : null,
      parts.includes('rules') ? fetchCampaignEvaluationRules(getAccessToken, campaignId, signal) : null,
      parts.includes('matrix') ? fetchCampaignEvaluationMatrix(getAccessToken, campaignId, signal) : null,
      parts.includes('self') ? fetchCampaignSelfEvaluations(getAccessToken, campaignId, signal) : null,
    ]);
    if (routeVersion.current !== version) return null;
    if (loadedCampaign) ctx.setCampaign(loadedCampaign);
    if (rules) {
      setEvaluationRules(rules);
      setSavedRules(rules);
      if (!hasRuleChanges) setSelectedRuleFormIds(ruleFormMap(rules));
    }
    if (matrix) {
      setEvaluationMatrix(matrix);
      setSavedMatrix(matrix);
      setSelectedMatrixAssignments(matrixAssignmentMap(matrix));
    }
    if (self) {
      setSelfEvaluations(self);
      setSavedSelf(self);
      setSelectedSelfForms(selfFormMap(self));
    }
    return loadedCampaign ?? campaign;
  }

  function refreshFailed(error: unknown, version: number, show: (message: string) => void, message: string) {
    onAuthError(error);
    if (routeVersion.current === version) show(message);
  }

  function clearMatrix() {
    setEvaluationMatrix(noMatrix);
    setSelectedMatrixAssignments({});
  }

  function toggleGroup(groupId: number) {
    if (isSavingGroups) return;
    setSelectedGroupIds((current) =>
      current.includes(groupId) ? current.filter((item) => item !== groupId) : [...current, groupId],
    );
    setGroupsMessage('');
    setRulesMessage('');
    setMatrixMessage('');
  }

  function discardGroups() {
    setSelectedGroupIds(campaignGroups.assignedGroupIds);
    setGroupsMessage('');
  }

  function activateRuleForm(groupId: number, evaluatorRoleId: number, evaluateeRoleId: number) {
    setActiveRuleKey(ruleKey(groupId, evaluatorRoleId, evaluateeRoleId));
  }

  function updateRuleForm(groupId: number, evaluatorRoleId: number, evaluateeRoleId: number, formId: number | null) {
    if (busy) return;
    const key = ruleKey(groupId, evaluatorRoleId, evaluateeRoleId);
    setActiveRuleKey(key);
    setSelectedRuleFormIds((current) => ({ ...current, [key]: formId }));
    setRulesMessage('');
    setMatrixMessage('');
  }

  function discardRules() {
    setSelectedRuleFormIds(ruleFormMap(scheduled ? savedRules : evaluationRules));
    setRulesMessage('');
  }

  function updateSelfForm(employeeId: number, formId: number | null) {
    if (busy) return;
    if (selfEvaluations.participants.find((person) => person.employeeId === employeeId)?.locked) return;
    setSelectedSelfForms((current) => ({ ...current, [employeeId]: formId }));
    setSelfMessage('');
  }

  function discardSelfForms() {
    setSelectedSelfForms(selfFormMap(scheduled ? savedSelf : selfEvaluations));
    setSelfMessage('');
  }

  // The matrix group with issued self-evaluations locked, when the matrix can be edited at all.
  function editableMatrixGroup(groupId: number) {
    if (isSavingMatrix || isSavingGroups || matrixPlanningReadiness !== 'ready') return undefined;
    const group = evaluationMatrix.groups.find((item) => item.groupId === groupId);
    return group && matrixGroupWithSelfLocks(evaluationMatrix, group);
  }

  function withSelfPairs(next: Record<string, boolean>, groupId: number, people: { id: number }[], selected: boolean) {
    let result = next;
    for (const person of people) {
      if (Boolean(result[matrixKey(groupId, person.id, person.id)]) === selected) {
        result = synchronizeSelfPair(evaluationMatrix.groups, result, groupId, person.id, selected);
      }
    }
    return result;
  }

  function toggleMatrixAssignment(groupId: number, evaluatorId: number, evaluateeId: number) {
    const group = editableMatrixGroup(groupId);
    if (!group) return;
    setSelectedMatrixAssignments((current) => {
      const next = toggleMatrixPair(group, evaluationRules, current, evaluatorId, evaluateeId);
      return next === current || evaluatorId !== evaluateeId
        ? next
        : synchronizeSelfPair(
            evaluationMatrix.groups,
            next,
            groupId,
            evaluatorId,
            Boolean(next[matrixKey(groupId, evaluatorId, evaluateeId)]),
          );
    });
    setMatrixMessage('');
  }

  function applyMatrixSelectAll(groupId: number) {
    const group = editableMatrixGroup(groupId);
    if (!group) return;
    const next = withSelfPairs(
      selectMatrixPairs(group, evaluationRules, selectedMatrixAssignments, false),
      groupId,
      group.employees,
      true,
    );
    setSelectedMatrixAssignments(next);
    setMatrixMessage(matrixDirty(next, selectedMatrixAssignments) ? '' : 'All eligible pairs are already selected.');
  }

  function applyMatrixSelfEvaluations(groupId: number) {
    const group = editableMatrixGroup(groupId);
    if (!group) return;
    const next = withSelfPairs(
      selectMatrixPairs(group, evaluationRules, selectedMatrixAssignments, true),
      groupId,
      group.employees,
      true,
    );
    const locked = group.employees.filter((person) =>
      group.assignments.some((item) => item.issued && item.evaluatorId === person.id && item.evaluateeId === person.id),
    ).length;
    setSelectedMatrixAssignments(next);
    setMatrixMessage(
      `${matrixDirty(next, selectedMatrixAssignments) ? 'Self-evaluation pairs selected as plans. Individual questionnaires are required before issuance.' : 'All eligible self-evaluation pairs are already selected.'}${locked ? ` ${locked} already-issued self-evaluations remain locked.` : ''}`,
    );
  }

  function applyMatrixMinimumReviewers(groupId: number, minimumReviewers: number) {
    const group = editableMatrixGroup(groupId);
    if (!group) return;
    try {
      const result = generateMatrixPairs(group, evaluationRules, selectedMatrixAssignments, minimumReviewers);
      setSelectedMatrixAssignments(result.selection);
      setMatrixMessage(
        result.unmet.length
          ? `Minimum could not be reached: ${result.unmet.join(', ')}.`
          : 'Requested peer-review minimum reached where eligible. Self-evaluations are not counted.',
      );
    } catch (error) {
      setMatrixMessage(errorMessage(error, 'Invalid review minimum.'));
    }
  }

  function applyMatrixDeleteAll(groupId: number) {
    const group = editableMatrixGroup(groupId);
    if (!group) return;
    setSelectedMatrixAssignments((current) =>
      withSelfPairs(clearMatrixPairs(group, evaluationRules, current), groupId, group.employees, false),
    );
    setMatrixMessage('');
  }

  function discardMatrix() {
    setSelectedMatrixAssignments(matrixAssignmentMap(scheduled ? savedMatrix : evaluationMatrix));
    setMatrixMessage('');
    setMatrixSaveError('');
  }

  const editable = (current: Campaign | null): current is Campaign =>
    current !== null && ctx.canManage && !current.isArchived && current.status !== 'closed';

  async function handleUpdateGroups(): Promise<boolean> {
    if (
      id === undefined ||
      isSavingGroups ||
      !hasGroupChanges ||
      !editable(campaign) ||
      !['draft', 'scheduled', 'active'].includes(campaign.status)
    )
      return false;
    if (hasRuleChanges || hasMatrixChanges || hasSelfChanges) {
      setGroupsMessage('Save or discard form-rule, self-evaluation and matrix changes before saving groups.');
      return false;
    }
    const removedCount = campaignGroups.assignedGroupIds.filter(
      (groupId) => !selectedGroupIds.includes(groupId),
    ).length;
    let saved = false;
    await runSetupAction(
      setIsSavingGroups,
      setGroupsMessage,
      'Campaign groups could not be updated.',
      async (version) => {
        const groups = await updateCampaignGroups(getAccessToken, id, selectedGroupIds);
        if (routeVersion.current !== version) return;
        setCampaignGroups(groups);
        setSelectedGroupIds(groups.assignedGroupIds);
        saved = true;
        let loaded: Campaign | null;
        try {
          loaded = await refreshSetup(id, ['rules', 'matrix', 'self', 'campaign'], version);
        } catch (error) {
          refreshFailed(
            error,
            version,
            setGroupsMessage,
            'Groups were saved, but campaign details could not be refreshed. Reload to see the latest status and assignments.',
          );
          return;
        }
        if (!loaded) return;
        notify(
          returnedToDraft(campaign, loaded)
            ? 'Groups saved. Campaign returned to Draft because the scheduled setup is incomplete.'
            : removedCount && campaign.status !== 'active'
              ? `${removedCount} campaign ${removedCount === 1 ? 'group' : 'groups'} removed with dependent configuration. Shared participants and eligible planned assignments were retained.`
              : 'Campaign groups saved automatically.',
        );
        ctx.setConfigurationFeedback(null);
      },
    );
    return saved;
  }

  async function handleUpdateRules() {
    if (id === undefined || busy || !hasRuleChanges || !editable(campaign)) return;
    if (hasMatrixChanges || hasGroupChanges) {
      setRulesMessage(
        'Wait for matrix and group changes to save, or discard them, before questionnaires can save automatically.',
      );
      return;
    }
    await runSetupAction(
      setIsSavingRules,
      setRulesMessage,
      'Campaign form rules could not be updated.',
      async (version) => {
        const rules = evaluationRules.groups.flatMap((group) =>
          group.rolePairs.flatMap((pair) => {
            const formId = selectedRuleFormIds[ruleKey(group.groupId, pair.evaluatorRoleId, pair.evaluateeRoleId)];
            return formId === null || formId === undefined
              ? []
              : [
                  {
                    companyGroupId: group.groupId,
                    evaluatorRoleId: pair.evaluatorRoleId,
                    evaluateeRoleId: pair.evaluateeRoleId,
                    formId,
                  },
                ];
          }),
        );
        const saved = await updateCampaignEvaluationRules(getAccessToken, id, rules);
        if (routeVersion.current !== version) return;
        setEvaluationRules(saved);
        setSavedRules(saved);
        setSelectedRuleFormIds(ruleFormMap(saved));
        notify('Questionnaire assignments saved automatically.');
        ctx.setConfigurationFeedback(null);
        try {
          if (returnedToDraft(campaign, await refreshSetup(id, ['matrix', 'campaign'], version))) {
            notify(
              'Questionnaires saved automatically. Campaign returned to Draft because the scheduled setup is incomplete.',
            );
          }
        } catch (error) {
          refreshFailed(
            error,
            version,
            setRulesMessage,
            'Questionnaires were saved, but assignment status could not be refreshed. Reload before making further changes.',
          );
        }
      },
    );
  }

  async function handleUpdateSelfForms() {
    if (id === undefined || busy || !hasSelfChanges || !editable(campaign)) return;
    if (hasMatrixChanges || hasGroupChanges) {
      setSelfMessage(
        'Wait for matrix and group changes to save, or discard them, before self-evaluations can save automatically.',
      );
      return;
    }
    await runSetupAction(setIsSavingSelf, setSelfMessage, 'Self-evaluations could not be saved.', async (version) => {
      const saved = await updateCampaignSelfEvaluations(
        getAccessToken,
        id,
        selfEvaluations.participants.map((person) => ({
          employeeId: person.employeeId,
          formId: selectedSelfForms[person.employeeId] ?? null,
        })),
      );
      if (routeVersion.current !== version) return;
      setSelfEvaluations(saved);
      setSavedSelf(saved);
      setSelectedSelfForms(selfFormMap(saved));
      notify('Self-evaluation questionnaires saved automatically.');
      ctx.setConfigurationFeedback(null);
      try {
        if (returnedToDraft(campaign, await refreshSetup(id, ['matrix', 'campaign', 'rules'], version))) {
          notify(
            'Self-evaluations saved automatically. Campaign returned to Draft because the scheduled setup is incomplete.',
          );
        }
      } catch (error) {
        refreshFailed(
          error,
          version,
          setSelfMessage,
          'Self-evaluation forms saved, but assignment status could not be refreshed.',
        );
      }
    });
  }

  async function handleUpdateMatrix() {
    if (id === undefined || busy || !hasMatrixChanges || matrixPlanningReadiness !== 'ready' || !editable(campaign))
      return;
    if (hasSelfChanges || hasGroupChanges) {
      setMatrixSaveError('Save or discard group and self-evaluation changes before the matrix can save automatically.');
      return;
    }
    setMatrixMessage('');
    await runSetupAction(
      setIsSavingMatrix,
      setMatrixSaveError,
      'Campaign evaluation matrix could not be updated.',
      async (version) => {
        const assignments = evaluationMatrix.groups.flatMap((group) =>
          group.employees.flatMap((evaluator) =>
            group.employees.flatMap((evaluatee) =>
              selectedMatrixAssignments[matrixKey(group.groupId, evaluator.id, evaluatee.id)]
                ? [{ companyGroupId: group.groupId, evaluatorId: evaluator.id, evaluateeId: evaluatee.id }]
                : [],
            ),
          ),
        );
        const saved = await updateCampaignEvaluationMatrix(getAccessToken, id, assignments);
        if (routeVersion.current !== version) return;
        setEvaluationMatrix({ groups: saved.groups, issuanceErrors: saved.issuanceErrors });
        setSavedMatrix(saved);
        setSelectedMatrixAssignments(matrixAssignmentMap(saved));
        try {
          await refreshSetup(id, ['matrix', 'self', 'campaign', 'rules'], version);
        } catch (error) {
          refreshFailed(
            error,
            version,
            setMatrixSaveError,
            'Matrix saved, but the latest assignment details could not be refreshed. Reload before making further changes.',
          );
        }
        if (routeVersion.current === version) ctx.setConfigurationFeedback(null);
      },
    );
  }

  async function handleIssuePlanned() {
    if (!id || busy || !editable(campaign) || campaign.status !== 'active') return;
    if (hasGroupChanges || hasRuleChanges || hasMatrixChanges || hasSelfChanges) {
      setIssuanceMessage('Save or discard staged setup changes before issuing planned evaluations.');
      return;
    }
    await runSetupAction(
      setIsIssuingPlanned,
      setIssuanceMessage,
      'Planned evaluations could not be issued.',
      async (version) => {
        const issued = await issueCampaignPlannedEvaluations(getAccessToken, id);
        if (routeVersion.current !== version) return;
        setEvaluationMatrix(issued);
        setSavedMatrix(issued);
        setSelectedMatrixAssignments(matrixAssignmentMap(issued));
        notify('Planned evaluations issued');
        try {
          await refreshSetup(id, ['campaign', 'rules'], version);
        } catch (error) {
          refreshFailed(
            error,
            version,
            ctx.toast.warning,
            'Evaluations were issued, but the latest campaign details couldn’t refresh. Reload to see them.',
          );
        }
      },
    );
  }

  return {
    internal: { load, refreshSetup, refreshFailed, clearMatrix },
    campaignGroups,
    evaluationRules,
    evaluationMatrix,
    selfEvaluations,
    persistedEvaluationRules: savedRules,
    persistedEvaluationMatrix: savedMatrix,
    persistedSelfEvaluations: savedSelf,
    selectedGroupIds,
    selectedRuleFormIds,
    selectedMatrixAssignments,
    selectedSelfForms,
    activeRuleKey,
    groupsMessage,
    rulesMessage,
    selfMessage,
    matrixMessage,
    matrixSaveError,
    issuanceMessage,
    isSavingGroups,
    isSavingRules,
    isSavingSelf,
    isSavingMatrix,
    isIssuingPlanned,
    isSetupPreviewLoading,
    setupPreviewError,
    hasGroupChanges,
    hasRuleChanges,
    hasMatrixChanges,
    hasSelfChanges,
    formProgress,
    matrixReadiness,
    matrixPlanningReadiness,
    toggleGroup,
    discardGroups,
    activateRuleForm,
    updateRuleForm,
    discardRules,
    updateSelfForm,
    discardSelfForms,
    toggleMatrixAssignment,
    applyMatrixSelectAll,
    applyMatrixSelfEvaluations,
    applyMatrixMinimumReviewers,
    applyMatrixDeleteAll,
    discardMatrix,
    handleUpdateGroups,
    handleUpdateRules,
    handleUpdateSelfForms,
    handleUpdateMatrix,
    handleIssuePlanned,
  };
}
