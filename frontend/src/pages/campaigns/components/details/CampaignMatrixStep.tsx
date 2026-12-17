import EvaluationMatrix from '../EvaluationMatrix';
import InlineMessage from '../../../../components/feedback/InlineMessage';
import LoadingState from '../../../../components/feedback/LoadingState';
import { matrixGroupWithSelfLocks } from '../../matrix.utils';
import type { Campaign } from '../../campaign.types';
import { countLabel, plannedFormGaps, type CampaignDetailsState, type SetupFlags } from './details-shared';

type Props = {
  campaign: Campaign;
  details: CampaignDetailsState;
  flags: SetupFlags;
  activeGroupId: number | null;
  onActiveGroupChange: (groupId: number) => void;
  minimum: string;
  onMinimumChange: (minimum: string) => void;
  onConfigureQuestionnaires: () => void;
  onConfigureSelf: () => void;
};

function MatrixHeader() {
  return (
    <div className="campaign-matrix-inline-header">
      <div>
        <h2>Evaluation matrix</h2>
        <p>Select which employees evaluate which other employees.</p>
      </div>
    </div>
  );
}

export default function CampaignMatrixStep({
  campaign,
  details,
  flags,
  activeGroupId,
  onActiveGroupChange,
  minimum,
  onMinimumChange,
  onConfigureQuestionnaires,
  onConfigureSelf,
}: Props) {
  const {
    evaluationMatrix,
    evaluationRules,
    selectedSelfForms,
    selectedMatrixAssignments,
    hasMatrixChanges,
    matrixPlanningReadiness,
    isSavingMatrix,
    isSavingGroups,
    isSavingRules,
    isSavingSelf,
    isIssuingPlanned,
    isSetupPreviewLoading,
    setupPreviewError,
    matrixSaveError,
    matrixMessage,
    formProgress,
    toggleMatrixAssignment,
    applyMatrixSelectAll,
    applyMatrixSelfEvaluations,
    applyMatrixMinimumReviewers,
    applyMatrixDeleteAll,
    handleUpdateMatrix,
    discardMatrix,
  } = details;
  const { canPlanPairs, canAssignForms, matrixAutoSaveBlocked } = flags;
  const { missingPeerPairCount, missingSelfPairCount, missingPlannedForms } = plannedFormGaps(details);
  const activeGroup =
    evaluationMatrix.groups.find((group) => group.groupId === activeGroupId) ?? evaluationMatrix.groups[0];
  const peerGap = missingPeerPairCount > 0 || formProgress.missing > 0;

  const notice = (
    <>
      {!!evaluationMatrix.issuanceErrors?.length && (
        <InlineMessage tone="warning" className="campaign-inline-message">
          <strong>Some planned evaluations couldn’t be issued:</strong>
          <ul>
            {evaluationMatrix.issuanceErrors.map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
        </InlineMessage>
      )}
      {matrixPlanningReadiness !== 'ready' && (
        <div className="campaign-matrix-prerequisite" role="status">
          <strong>
            {matrixPlanningReadiness === 'empty'
              ? 'No employees available for evaluation planning'
              : campaign.status === 'scheduled'
                ? 'Select campaign groups first'
                : 'Save campaign groups first'}
          </strong>
          <p>
            {matrixPlanningReadiness === 'empty'
              ? 'Selected groups need active employees before evaluation pairs can be planned.'
              : campaign.status === 'scheduled'
                ? 'Select a campaign group to plan evaluation pairs.'
                : 'Select and save a campaign group to plan evaluation pairs.'}
          </p>
        </div>
      )}
      {matrixPlanningReadiness === 'ready' && missingPlannedForms && (
        <div className="campaign-matrix-requirements" role="status">
          <div>
            <strong>Questionnaires needed before issuance</strong>
            <p>
              {missingPeerPairCount > 0
                ? `${countLabel(missingPeerPairCount, 'selected peer pair')} ${missingPeerPairCount === 1 ? 'needs' : 'need'} a role-based questionnaire.`
                : formProgress.missing > 0
                  ? `${countLabel(formProgress.missing, 'required role relationship')} ${formProgress.missing === 1 ? 'needs' : 'need'} a valid questionnaire.`
                  : null}
              {peerGap && missingSelfPairCount > 0 && ' '}
              {missingSelfPairCount > 0 &&
                `${countLabel(missingSelfPairCount, 'selected self-evaluation pair')} ${missingSelfPairCount === 1 ? 'needs' : 'need'} an individual questionnaire.`}
            </p>
          </div>
          <div className="campaign-matrix-requirements-actions">
            {peerGap && (
              <button className="btn btn-secondary" type="button" onClick={onConfigureQuestionnaires}>
                {canAssignForms ? 'Configure questionnaires' : 'View questionnaire assignments'}
              </button>
            )}
            {missingSelfPairCount > 0 && (
              <button className="btn btn-secondary" type="button" onClick={onConfigureSelf}>
                Configure self-evaluations
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  const otherSaveRunning = isSavingGroups || isSavingRules || isSavingSelf || isIssuingPlanned;
  return (
    <section className="campaign-rules-card campaign-matrix-workspace" id="campaign-evaluation-matrix" tabIndex={-1}>
      {isSetupPreviewLoading && campaign.status === 'scheduled' ? (
        <>
          <MatrixHeader />
          <LoadingState variant="section" label="Loading evaluation pairs" />
        </>
      ) : activeGroup ? (
        <EvaluationMatrix
          group={matrixGroupWithSelfLocks(evaluationMatrix, activeGroup)}
          notice={notice}
          groups={evaluationMatrix.groups}
          onGroupChange={onActiveGroupChange}
          rules={evaluationRules}
          selfForms={selectedSelfForms}
          selection={selectedMatrixAssignments}
          matrixDirty={hasMatrixChanges}
          rulesDirty={false}
          editable={
            canPlanPairs &&
            matrixPlanningReadiness === 'ready' &&
            !matrixAutoSaveBlocked &&
            !otherSaveRunning &&
            !(matrixSaveError && !hasMatrixChanges)
          }
          disabledReason={
            !canPlanPairs
              ? 'This campaign is read-only.'
              : matrixAutoSaveBlocked
                ? 'Save or discard group and self-evaluation changes before editing the matrix.'
                : matrixPlanningReadiness === 'groups'
                  ? 'Select and save campaign groups before editing the matrix.'
                  : matrixPlanningReadiness === 'empty'
                    ? 'Selected groups have no active employees.'
                    : matrixSaveError && !hasMatrixChanges
                      ? 'Reload to refresh the saved matrix details.'
                      : ''
          }
          minimum={minimum}
          onMinimumChange={onMinimumChange}
          saving={isSavingMatrix}
          saveDisabled={
            !canPlanPairs ||
            matrixAutoSaveBlocked ||
            isSavingMatrix ||
            otherSaveRunning ||
            isSetupPreviewLoading ||
            !!setupPreviewError ||
            !hasMatrixChanges ||
            matrixPlanningReadiness !== 'ready'
          }
          saveError={matrixSaveError}
          autosaveBlockedReason={
            matrixAutoSaveBlocked
              ? 'Save or discard group and self-evaluation changes before the matrix can save automatically.'
              : ''
          }
          message={matrixMessage}
          onToggle={toggleMatrixAssignment}
          onAddAll={applyMatrixSelectAll}
          onAddSelf={applyMatrixSelfEvaluations}
          onGenerate={applyMatrixMinimumReviewers}
          onClear={applyMatrixDeleteAll}
          onSave={handleUpdateMatrix}
          onDiscard={discardMatrix}
        />
      ) : (
        <>
          <MatrixHeader />
          {notice}
          <div className="campaign-groups-empty">Select at least one campaign group before setting up evaluations.</div>
        </>
      )}
    </section>
  );
}
