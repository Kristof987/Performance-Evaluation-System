import CampaignModal from '../CampaignModal';
import CampaignForm from '../CampaignForm';
import InlineMessage from '../../../../components/feedback/InlineMessage';
import Pending from '../../../../components/feedback/Pending';
import LoadingState from '../../../../components/feedback/LoadingState';
import type { Campaign } from '../../campaign.types';
import { messageTone, type CampaignDetailsState } from './details-shared';

type Props = {
  campaign: Campaign;
  details: CampaignDetailsState;
  canEdit: boolean;
  removedGroupIds: number[];
  groupRemovalOpen: boolean;
  onGroupRemovalClosed: () => void;
};

function destructiveText(action: 'delete' | 'archive' | 'unarchive', campaign: Campaign) {
  if (action === 'delete')
    return `Permanently delete ${campaign.name}? This cannot be undone. Only campaigns confirmed eligible by the server can be deleted.`;
  if (action === 'unarchive') return `Unarchive ${campaign.name}? It will appear in the default campaign list again.`;
  return campaign.status === 'paused'
    ? `Archive ${campaign.name}? It will remain Paused. Employees cannot access its questionnaires, and it must be unarchived before HR can resume it. Its history and saved data remain available to authorized HR users.`
    : `Archive ${campaign.name}? It will remain Closed and hidden from the default list. All historical evaluations, snapshots and answers will be preserved.`;
}

export default function CampaignDetailModals({
  campaign,
  details,
  canEdit,
  removedGroupIds,
  groupRemovalOpen,
  onGroupRemovalClosed,
}: Props) {
  const {
    destructiveAction,
    destructiveError,
    isChangingArchive,
    deletionEligibility,
    closeDestructiveConfirmation,
    handleDestructiveAction,
    confirmationAction,
    operationalMetrics,
    confirmationError,
    isLoadingMetrics,
    isChangingLifecycle,
    closeLifecycleConfirmation,
    handleLifecycleAction,
    isSavingGroups,
    groupsMessage,
    discardGroups,
    handleUpdateGroups,
    campaignGroups,
    evaluationRules,
    evaluationMatrix,
    selfEvaluations,
    persistedEvaluationRules,
    persistedEvaluationMatrix,
    persistedSelfEvaluations,
    selectedGroupIds,
    isEditOpen,
    closeEdit,
    form,
    saveMessage,
    isSavingCampaign,
    hasEditChanges,
    updateForm,
    handleUpdateCampaign,
  } = details;

  // A Scheduled campaign shows the saved setup while it is being edited, so that is what removal affects.
  const scheduled = campaign.status === 'scheduled';
  const removalRules = scheduled ? persistedEvaluationRules : evaluationRules;
  const removalMatrix = scheduled ? persistedEvaluationMatrix : evaluationMatrix;
  const removalSelf = scheduled ? persistedSelfEvaluations : selfEvaluations;
  const removedGroupNames = removedGroupIds.map(
    (groupId) => campaignGroups.availableGroups.find((group) => group.id === groupId)?.name ?? `Group ${groupId}`,
  );
  const removedRules = removalRules.groups
    .filter((group) => removedGroupIds.includes(group.groupId))
    .reduce((count, group) => count + group.rolePairs.filter((pair) => pair.formId != null).length, 0);
  const removedAssignments = removalMatrix.groups
    .filter((group) => removedGroupIds.includes(group.groupId))
    .flatMap((group) => group.assignments);
  const remainingParticipantIds = new Set(
    evaluationMatrix.groups
      .filter((group) => selectedGroupIds.includes(group.groupId))
      .flatMap((group) => group.employees.map((person) => person.id)),
  );
  const removedSelfForms = removalSelf.participants.filter(
    (person) => person.formId != null && !remainingParticipantIds.has(person.employeeId),
  ).length;

  function cancelGroupRemoval() {
    discardGroups();
    onGroupRemovalClosed();
  }

  return (
    <>
      {destructiveAction && (
        <CampaignModal mode={destructiveAction} onClose={closeDestructiveConfirmation}>
          <div className="campaign-copy-preview">
            <p>{destructiveText(destructiveAction, campaign)}</p>
            {destructiveAction === 'delete' && (
              <p>
                The campaign and its campaign-specific setup will be permanently removed. Shared Groups, Forms and
                Employees will not be deleted.
              </p>
            )}
            {destructiveError && <InlineMessage tone="error">{destructiveError}</InlineMessage>}
            <div className="campaign-modal-actions">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={isChangingArchive}
                onClick={closeDestructiveConfirmation}
              >
                Cancel
              </button>
              <button
                className={`btn ${destructiveAction === 'delete' ? 'btn-danger' : 'btn-primary'}`}
                type="button"
                disabled={isChangingArchive || (destructiveAction === 'delete' && !deletionEligibility?.can_delete)}
                onClick={handleDestructiveAction}
              >
                {isChangingArchive ? (
                  <Pending label="Updating" />
                ) : destructiveAction === 'delete' ? (
                  'Delete permanently'
                ) : destructiveAction === 'archive' ? (
                  'Archive campaign'
                ) : (
                  'Unarchive campaign'
                )}
              </button>
            </div>
          </div>
        </CampaignModal>
      )}

      {confirmationAction && (
        <CampaignModal mode={confirmationAction} onClose={closeLifecycleConfirmation}>
          <div className="campaign-copy-preview">
            <p>
              {confirmationAction === 'review' ? 'Move this active campaign to review?' : 'Close this review campaign?'}{' '}
              Completion is based on issued evaluations, not planned assignments.
            </p>
            <p>
              {confirmationAction === 'review'
                ? 'Filling ends for good: incomplete evaluations can no longer be filled in or submitted, and the campaign cannot return to Active. If people need more time, extend the deadline instead.'
                : 'Closing blocks employee questionnaire access. Incomplete assignments remain incomplete historical records; submitted answers and snapshots are preserved.'}
            </p>
            {isLoadingMetrics && <LoadingState variant="section" label="Loading completion figures" />}
            {operationalMetrics && !isLoadingMetrics && (
              <dl className="campaign-copy-counts">
                <div>
                  <dt>Total issued</dt>
                  <dd>{operationalMetrics.total}</dd>
                </div>
                <div>
                  <dt>Submitted</dt>
                  <dd>{operationalMetrics.submitted}</dd>
                </div>
                <div>
                  <dt>Incomplete</dt>
                  <dd>{operationalMetrics.incomplete}</dd>
                </div>
                <div>
                  <dt>Completion</dt>
                  <dd>{operationalMetrics.completion_rate}%</dd>
                </div>
              </dl>
            )}
            {confirmationError && <InlineMessage tone="error">{confirmationError}</InlineMessage>}
            <div className="campaign-modal-actions">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={isChangingLifecycle}
                onClick={closeLifecycleConfirmation}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={isLoadingMetrics || isChangingLifecycle || !operationalMetrics || !!confirmationError}
                onClick={() => handleLifecycleAction(confirmationAction)}
              >
                {isChangingLifecycle ? (
                  <Pending label="Updating" />
                ) : confirmationAction === 'review' ? (
                  'Confirm move to review'
                ) : (
                  'Confirm close'
                )}
              </button>
            </div>
          </div>
        </CampaignModal>
      )}

      {groupRemovalOpen && (
        <CampaignModal
          mode="remove-group"
          onClose={() => {
            if (!isSavingGroups) cancelGroupRemoval();
          }}
        >
          <div className="campaign-copy-preview">
            <p>
              Remove <strong>{removedGroupNames.join(', ')}</strong> from this campaign? The group records, Forms,
              Templates and Sections remain available.
            </p>
            <dl className="campaign-copy-counts">
              <div>
                <dt>Campaign groups removed</dt>
                <dd>{removedGroupIds.length}</dd>
              </div>
              <div>
                <dt>Form assignment rules removed</dt>
                <dd>{removedRules}</dd>
              </div>
              <div>
                <dt>Self-evaluation form settings no longer needed</dt>
                <dd>{removedSelfForms}</dd>
              </div>
              <div>
                <dt>Planned evaluator-evaluatee assignments affected</dt>
                <dd>{removedAssignments.filter((item) => !item.issued).length}</dd>
              </div>
              <div>
                <dt>Issued assignments protected</dt>
                <dd>{removedAssignments.filter((item) => item.issued).length}</dd>
              </div>
            </dl>
            <p>
              Participants and self-evaluations shared with remaining groups stay. Eligible shared planned assignments
              move to a remaining group; issued evaluations cannot be removed. If a Scheduled campaign becomes
              incomplete, it returns to Draft.
            </p>
            {groupsMessage && <InlineMessage tone={messageTone(groupsMessage)}>{groupsMessage}</InlineMessage>}
            <div className="campaign-modal-actions">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={isSavingGroups}
                onClick={cancelGroupRemoval}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                type="button"
                disabled={removedAssignments.some((item) => item.issued)}
                onClick={async () => {
                  if (await handleUpdateGroups()) onGroupRemovalClosed();
                }}
              >
                {isSavingGroups ? <Pending label="Saving" /> : 'Remove and save setup'}
              </button>
            </div>
          </div>
        </CampaignModal>
      )}

      {isEditOpen && canEdit && (
        <CampaignModal mode="edit" onClose={closeEdit}>
          <CampaignForm
            form={form}
            campaign={campaign}
            message={saveMessage}
            isSaving={isSavingCampaign}
            hasChanges={hasEditChanges}
            updateForm={updateForm}
            onSubmit={handleUpdateCampaign}
            onCancel={closeEdit}
          />
        </CampaignModal>
      )}
    </>
  );
}
