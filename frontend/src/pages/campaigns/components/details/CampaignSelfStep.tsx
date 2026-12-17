import { ChevronDown } from 'lucide-react';
import InlineMessage from '../../../../components/feedback/InlineMessage';
import LoadingState from '../../../../components/feedback/LoadingState';
import type { Campaign } from '../../campaign.types';
import { countLabel, messageTone, type CampaignDetailsState, type SetupFlags } from './details-shared';

type Props = {
  campaign: Campaign;
  details: CampaignDetailsState;
  flags: SetupFlags;
  assignedCount: number;
  expanded: boolean;
  onToggleExpanded: () => void;
};

export default function CampaignSelfStep({
  campaign,
  details,
  flags,
  assignedCount,
  expanded,
  onToggleExpanded,
}: Props) {
  const {
    selfEvaluations,
    evaluationMatrix,
    selectedSelfForms,
    isSavingSelf,
    hasSelfChanges,
    selfMessage,
    hasGroupChanges,
    hasMatrixChanges,
    isSetupPreviewLoading,
    setupPreviewError,
    updateSelfForm,
    discardSelfForms,
    handleUpdateSelfForms,
  } = details;
  const { canEdit, setupSaveBusy } = flags;
  const waitingForOthers = hasGroupChanges || hasMatrixChanges;
  const validForms = new Set(selfEvaluations.forms.map((item) => item.id));
  const issuedSelfIds = new Set(
    evaluationMatrix.groups.flatMap((group) =>
      group.assignments
        .filter((assignment) => assignment.issued && assignment.evaluatorId === assignment.evaluateeId)
        .map((assignment) => assignment.evaluatorId),
    ),
  );
  const autosaveStatus = isSavingSelf
    ? 'Saving self-evaluations...'
    : hasSelfChanges
      ? selfMessage
        ? 'Not saved'
        : waitingForOthers
          ? 'Waiting for groups and matrix...'
          : 'Waiting to save...'
      : selfMessage
        ? 'Saved; refresh required'
        : 'Saved automatically';

  return (
    <section className="campaign-rules-card campaign-self-workspace" id="campaign-self-evaluations" tabIndex={-1}>
      <div className="campaign-groups-heading">
        <div>
          <h2>Self-evaluations</h2>
          <p>Optionally assign a self-evaluation questionnaire to individual employees.</p>
        </div>
        {canEdit && (
          <div className="campaign-assignment-autosave">
            <span role="status">{autosaveStatus}</span>
            {hasSelfChanges && !setupSaveBusy && (
              <button className="btn btn-secondary" type="button" onClick={discardSelfForms}>
                Discard changes
              </button>
            )}
            {hasSelfChanges && selfMessage && (
              <button
                className="btn btn-secondary"
                type="button"
                disabled={setupSaveBusy || waitingForOthers || isSetupPreviewLoading || !!setupPreviewError}
                onClick={handleUpdateSelfForms}
              >
                Retry saving
              </button>
            )}
          </div>
        )}
      </div>
      {waitingForOthers && (
        <p className="campaign-setup-guidance" role="status">
          Wait for matrix and group changes to save, or discard them, before changing self-evaluation questionnaires.
        </p>
      )}
      {isSetupPreviewLoading && campaign.status === 'scheduled' ? (
        <LoadingState variant="section" label="Loading participants" />
      ) : selfEvaluations.participants.length === 0 ? (
        <div className="campaign-groups-empty">
          Select campaign groups with active participants to configure self-evaluations.
        </div>
      ) : (
        <div className="campaign-rule-group">
          <div className="campaign-rule-group-title">
            <button
              className="campaign-rule-group-toggle"
              type="button"
              aria-expanded={expanded}
              aria-controls="campaign-self-participant-list"
              onClick={onToggleExpanded}
            >
              <span className="campaign-rule-group-label">
                <strong>Campaign participants</strong>
                <small>
                  {countLabel(selfEvaluations.participants.length, 'participant')} · {assignedCount} assigned
                </small>
              </span>
              <span className="campaign-rule-status-badge">Optional</span>
              <ChevronDown
                className={expanded ? 'campaign-rule-chevron expanded' : 'campaign-rule-chevron'}
                size={18}
                aria-hidden="true"
              />
            </button>
          </div>
          <div className="campaign-rule-table-wrap" id="campaign-self-participant-list" hidden={!expanded}>
            <table className="campaign-rule-table campaign-self-table">
              <thead>
                <tr>
                  <th scope="col">Participant</th>
                  <th scope="col">Groups</th>
                  <th scope="col">Assigned questionnaire</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {selfEvaluations.participants.map((person) => {
                  const locked = person.locked || issuedSelfIds.has(person.employeeId);
                  const assigned = validForms.has(selectedSelfForms[person.employeeId] ?? -1);
                  return (
                    <tr key={person.employeeId}>
                      <th scope="row">
                        <strong>{person.name}</strong>
                        <small>{person.roleName}</small>
                      </th>
                      <td>{person.groupNames.join(', ')}</td>
                      <td>
                        <select
                          className="form-control"
                          aria-label={`Self-evaluation questionnaire for ${person.name}${locked ? ', issued and locked' : ''}`}
                          title={locked ? 'Issued self-evaluation is protected.' : undefined}
                          value={selectedSelfForms[person.employeeId] ?? ''}
                          disabled={
                            !canEdit ||
                            locked ||
                            setupSaveBusy ||
                            waitingForOthers ||
                            (!!selfMessage && !hasSelfChanges)
                          }
                          onChange={(event) =>
                            updateSelfForm(
                              person.employeeId,
                              event.target.value === '' ? null : Number(event.target.value),
                            )
                          }
                        >
                          <option value="">No form</option>
                          {selfEvaluations.forms.map((form) => (
                            <option key={form.id} value={form.id}>
                              {form.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <span
                          className={`campaign-rule-row-status ${locked ? 'locked' : assigned ? 'assigned' : 'optional'}`}
                        >
                          <span aria-hidden="true" />
                          {locked ? 'Locked' : assigned ? 'Assigned' : 'Optional'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {selfMessage && (
        <InlineMessage tone={messageTone(selfMessage)} className="campaign-inline-message">
          {selfMessage}
        </InlineMessage>
      )}
    </section>
  );
}
