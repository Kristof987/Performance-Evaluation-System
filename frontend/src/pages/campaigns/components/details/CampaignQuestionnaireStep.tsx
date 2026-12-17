import { ArrowUpRight, ChevronDown } from 'lucide-react';
import InlineMessage from '../../../../components/feedback/InlineMessage';
import Pending from '../../../../components/feedback/Pending';
import LoadingState from '../../../../components/feedback/LoadingState';
import { useConfirm } from '../../../../components/feedback/feedback-context';
import { matrixSelectedCount } from '../../matrix.utils';
import type { Campaign } from '../../campaign.types';
import { countLabel, plannedFormGaps, type CampaignDetailsState, type SetupFlags } from './details-shared';

type Props = {
  campaign: Campaign;
  details: CampaignDetailsState;
  flags: SetupFlags;
  expandedGroups: Set<number>;
  onToggleGroup: (groupId: number) => void;
  onOpenPairs: () => void;
  onOpenSelf: () => void;
};

const LOCKED_RULE = 'Issued evaluations use this form rule. The rule is locked.';

export default function CampaignQuestionnaireStep({
  campaign,
  details,
  flags,
  expandedGroups,
  onToggleGroup,
  onOpenPairs,
  onOpenSelf,
}: Props) {
  const confirm = useConfirm();
  const {
    evaluationRules,
    evaluationMatrix,
    selectedRuleFormIds,
    selectedGroupIds,
    selectedMatrixAssignments,
    formProgress,
    isSavingRules,
    hasRuleChanges,
    hasGroupChanges,
    hasMatrixChanges,
    rulesMessage,
    selfMessage,
    matrixSaveError,
    groupsMessage,
    isSetupPreviewLoading,
    setupPreviewError,
    isIssuingPlanned,
    issuanceMessage,
    updateRuleForm,
    discardRules,
    handleUpdateRules,
    handleIssuePlanned,
  } = details;
  const { canAssignForms, fillingEnded, setupDirty, setupSaveBusy } = flags;
  const { unissuedPairCount, missingPlannedForms } = plannedFormGaps(details);
  const validFormIds = new Set(evaluationRules.forms.map((form) => form.id));
  const selectedPairs = matrixSelectedCount(selectedMatrixAssignments);
  const savedPairCount = new Set(
    evaluationMatrix.groups.flatMap((group) =>
      group.assignments.map((assignment) => `${assignment.evaluatorId}:${assignment.evaluateeId}`),
    ),
  ).size;
  const displayedRelationships = evaluationRules.groups.reduce((total, group) => total + group.rolePairs.length, 0);
  const waitingForOthers = hasGroupChanges || hasMatrixChanges;

  const autosaveStatus = isSavingRules ? (
    <Pending label="Saving questionnaires" />
  ) : hasRuleChanges ? (
    rulesMessage ? (
      'Not saved'
    ) : waitingForOthers ? (
      'Waiting for groups and matrix...'
    ) : (
      'Waiting to save...'
    )
  ) : rulesMessage ? (
    'Saved; refresh required'
  ) : (
    'Saved automatically'
  );
  const nextHint =
    isSetupPreviewLoading || setupPreviewError
      ? setupPreviewError
        ? 'The setup preview is unavailable.'
        : 'Loading required questionnaire relationships.'
      : formProgress.missing > 0
        ? `${countLabel(formProgress.missing, 'selected role relationship')} ${formProgress.missing === 1 ? 'still needs' : 'still need'} a questionnaire before issuance.`
        : hasRuleChanges
          ? rulesMessage
            ? 'Automatic saving failed. Retry or discard changes before issuance.'
            : 'Questionnaire changes are saving automatically. Wait before continuing.'
          : missingPlannedForms
            ? 'Planned self-evaluation pairs need individual questionnaires before issuance.'
            : savedPairCount > 0
              ? 'Required questionnaires are assigned. Planned pairs are ready for issuance when the campaign lifecycle allows it.'
              : 'Save evaluation pairs first to determine which questionnaires are required.';
  const issueHint = fillingEnded
    ? 'Filling has ended, so planned evaluations can no longer be issued.'
    : campaign.status === 'paused'
      ? 'Ready pairs will be issued on resume; employees cannot access them while paused.'
      : campaign.status === 'draft' || campaign.status === 'scheduled'
        ? 'Validated plans are issued during campaign activation.'
        : formProgress.missing > 0 || missingPlannedForms
          ? 'Assign questionnaires for every planned pair before issuing; changes save automatically.'
          : setupDirty || setupSaveBusy
            ? 'Wait for automatic saving, or resolve any unsaved changes, before issuing.'
            : 'Issue validated plans with immutable questionnaire snapshots.';

  async function issuePlanned() {
    const ok = await confirm({
      title: `Issue ${countLabel(unissuedPairCount, 'planned evaluation')}?`,
      message: 'Evaluators get access right away, and the questionnaire snapshots can’t be changed once issued.',
      confirmLabel: 'Issue evaluations',
    });
    if (ok) void handleIssuePlanned();
  }

  return (
    <section
      className="campaign-rules-card campaign-questionnaire-workspace"
      id="campaign-form-assignment-rules"
      tabIndex={-1}
    >
      <div className="campaign-groups-heading">
        <div>
          <h2>Questionnaire assignments</h2>
          <p>Assign questionnaires to evaluator–evaluatee role relationships.</p>
        </div>
        {canAssignForms && (
          <div className="campaign-assignment-autosave">
            <span role="status">{autosaveStatus}</span>
            {hasRuleChanges && !setupSaveBusy && (
              <button className="btn btn-secondary" type="button" onClick={discardRules}>
                Discard changes
              </button>
            )}
            {hasRuleChanges && rulesMessage && (
              <button
                className="btn btn-secondary"
                type="button"
                disabled={setupSaveBusy || waitingForOthers || isSetupPreviewLoading || !!setupPreviewError}
                onClick={handleUpdateRules}
              >
                Retry saving
              </button>
            )}
          </div>
        )}
      </div>
      {!isSetupPreviewLoading && savedPairCount === 0 && selectedGroupIds.length > 0 && (
        <div className="campaign-questionnaire-empty-plan" role="alert">
          <strong>No saved evaluation pairs yet.</strong>
          <span>
            {selectedPairs > 0
              ? 'Save your staged matrix selections first. '
              : 'Select and save evaluation pairs first. '}
            You can review optional role assignments here, but required questionnaires are determined by saved pairs.
          </span>
          <button className="campaign-link" type="button" onClick={onOpenPairs}>
            Open evaluation assignments
          </button>
        </div>
      )}

      {isSetupPreviewLoading && campaign.status === 'scheduled' ? (
        <LoadingState variant="section" label="Loading questionnaire assignments" />
      ) : evaluationRules.groups.length === 0 ? (
        <div className="campaign-groups-empty">
          Select at least one campaign group before assigning forms to role relationships.
        </div>
      ) : (
        <div className="campaign-rule-groups">
          {evaluationRules.groups.map((group) => {
            const progress = formProgress.groups.find((item) => item.groupId === group.groupId);
            const expanded = expandedGroups.has(group.groupId);
            return (
              <div className="campaign-rule-group" key={group.groupId}>
                <div className="campaign-rule-group-title">
                  <button
                    className="campaign-rule-group-toggle"
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`campaign-rules-${group.groupId}`}
                    onClick={() => onToggleGroup(group.groupId)}
                  >
                    <span className="campaign-rule-group-label">
                      <strong>{group.groupName}</strong>
                      <small>
                        {countLabel(group.rolePairs.length, 'role relationship')} ·{' '}
                        {progress?.missing
                          ? countLabel(progress.missing, 'missing assignment')
                          : progress?.required
                            ? 'All required assignments configured'
                            : 'No required assignments'}
                      </small>
                    </span>
                    <span
                      className={`campaign-rule-status-badge${progress?.missing ? ' incomplete' : progress?.required ? ' complete' : ''}`}
                    >
                      {progress?.missing
                        ? `${progress.missing} missing`
                        : progress?.required
                          ? 'Complete'
                          : 'No required forms'}
                    </span>
                    <ChevronDown
                      className={expanded ? 'campaign-rule-chevron expanded' : 'campaign-rule-chevron'}
                      size={18}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <div id={`campaign-rules-${group.groupId}`} hidden={!expanded}>
                  {group.rolePairs.length === 0 ? (
                    <div className="campaign-groups-empty">This group has no active members with roles yet.</div>
                  ) : (
                    <div className="campaign-rule-table-wrap">
                      <table className="campaign-rule-table campaign-questionnaire-table">
                        <thead>
                          <tr>
                            <th scope="col">Role relationship</th>
                            <th scope="col">Assigned questionnaire</th>
                            <th scope="col">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.rolePairs.map((pair) => {
                            const ruleKey = `${group.groupId}:${pair.evaluatorRoleId}:${pair.evaluateeRoleId}`;
                            const assigned = validFormIds.has(selectedRuleFormIds[ruleKey] ?? -1);
                            return (
                              <tr key={ruleKey}>
                                <th scope="row" className="campaign-rule-relationship">
                                  {pair.evaluatorRoleName} <span aria-hidden="true">→</span> {pair.evaluateeRoleName}
                                </th>
                                <td>
                                  <div className="campaign-rule-form-cell">
                                    <select
                                      id={`campaign-rule-${group.groupId}-${pair.evaluatorRoleId}-${pair.evaluateeRoleId}`}
                                      className="form-control"
                                      aria-label={`${group.groupName}: ${pair.evaluatorRoleName} evaluates ${pair.evaluateeRoleName} form`}
                                      value={selectedRuleFormIds[ruleKey] ?? ''}
                                      disabled={
                                        !canAssignForms ||
                                        pair.locked ||
                                        setupSaveBusy ||
                                        waitingForOthers ||
                                        (!!rulesMessage && !hasRuleChanges)
                                      }
                                      title={pair.locked ? LOCKED_RULE : undefined}
                                      onChange={(event) =>
                                        updateRuleForm(
                                          group.groupId,
                                          pair.evaluatorRoleId,
                                          pair.evaluateeRoleId,
                                          event.target.value === '' ? null : Number(event.target.value),
                                        )
                                      }
                                    >
                                      <option value="">No form</option>
                                      {evaluationRules.forms.map((form) => (
                                        <option key={form.id} value={form.id}>
                                          {form.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </td>
                                <td>
                                  <span
                                    className={`campaign-rule-row-status ${pair.locked ? 'locked' : !pair.required ? 'optional' : assigned ? 'assigned' : 'required'}`}
                                    title={pair.locked ? LOCKED_RULE : undefined}
                                  >
                                    <span aria-hidden="true" />
                                    {pair.locked
                                      ? 'Locked'
                                      : !pair.required
                                        ? 'Optional'
                                        : assigned
                                          ? 'Assigned'
                                          : 'Form required'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="campaign-rule-totals">
        <span>
          {countLabel(displayedRelationships, 'role relationship')} displayed · {formProgress.configured} of{' '}
          {formProgress.required} required configured
          {formProgress.missing > 0 && ` · ${countLabel(formProgress.missing, 'missing assignment')}`}
        </span>
        {rulesMessage && <strong role="alert">{rulesMessage}</strong>}
      </div>
      <div className="campaign-rule-next">
        <div>
          <strong>What happens next?</strong>
          <p>Review optional self-evaluations, or finish any missing questionnaires before issuance.</p>
          <small>{nextHint}</small>
        </div>
        <button
          className="btn btn-secondary"
          type="button"
          disabled={setupSaveBusy || hasRuleChanges}
          onClick={onOpenSelf}
        >
          Continue to self-evaluations <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
      {unissuedPairCount > 0 && (
        <div className="campaign-rule-issue">
          <div>
            <strong>{countLabel(unissuedPairCount, 'planned evaluation')} pending issuance</strong>
            <p>{issueHint}</p>
          </div>
          {canAssignForms && campaign.status === 'active' && (
            <button
              className="btn btn-primary"
              type="button"
              disabled={
                setupSaveBusy ||
                setupDirty ||
                formProgress.missing > 0 ||
                missingPlannedForms ||
                !!rulesMessage ||
                !!selfMessage ||
                !!matrixSaveError ||
                !!groupsMessage
              }
              onClick={() => {
                void issuePlanned();
              }}
            >
              {isIssuingPlanned ? <Pending label="Issuing" /> : 'Issue ready evaluations'}
            </button>
          )}
        </div>
      )}
      {issuanceMessage && (
        <InlineMessage tone="error" className="campaign-inline-message">
          {issuanceMessage}
        </InlineMessage>
      )}
    </section>
  );
}
