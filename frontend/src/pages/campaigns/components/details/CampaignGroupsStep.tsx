import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import CampaignGroupPreview from '../CampaignGroupPreview';
import InlineMessage from '../../../../components/feedback/InlineMessage';
import Pending from '../../../../components/feedback/Pending';
import { errorMessage } from '../../../../app/errors';
import type { AccessTokenGetter } from '../../../../auth/authenticated-api';
import { fetchPeople, type Employee } from '../../../people/people.api';
import type { Campaign } from '../../campaign.types';
import { countLabel, messageTone, type CampaignDetailsState, type SetupFlags } from './details-shared';

type Props = {
  campaign: Campaign;
  details: CampaignDetailsState;
  flags: SetupFlags;
  getAccessToken: AccessTokenGetter;
  onRetrySave: () => void;
  onContinue: () => void;
};

export default function CampaignGroupsStep({
  campaign,
  details,
  flags,
  getAccessToken,
  onRetrySave,
  onContinue,
}: Props) {
  const {
    campaignGroups,
    selectedGroupIds,
    evaluationMatrix,
    groupsMessage,
    isSavingGroups,
    hasGroupChanges,
    isSetupPreviewLoading,
    setupPreviewError,
    toggleGroup,
    discardGroups,
  } = details;
  const { canEdit, groupSaveBlocked } = flags;
  const [search, setSearch] = useState('');
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [peopleError, setPeopleError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetchPeople(getAccessToken, controller.signal)
      .then((people) => {
        if (!controller.signal.aborted) setEmployees(people.employees);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPeopleError(errorMessage(error, 'Employee preview could not be loaded.'));
      });
    return () => controller.abort();
  }, [campaign.id, getAccessToken]);

  const lockedGroups = new Set(
    evaluationMatrix.groups
      .filter((group) => group.assignments.some((assignment) => assignment.issued))
      .map((group) => group.groupId),
  );
  const activeCounts = new Map<number, number>();
  for (const employee of employees ?? []) {
    if (employee.status !== 'Active') continue;
    for (const groupId of employee.groupIds) activeCounts.set(groupId, (activeCounts.get(groupId) ?? 0) + 1);
  }
  const query = search.trim().toLowerCase();

  return (
    <div className="campaign-groups-workspace">
      <section className="campaign-groups-card" id="campaign-groups" tabIndex={-1}>
        <div className="campaign-groups-heading">
          <div>
            <h2>Campaign groups</h2>
            <p>Select which company groups are included in this campaign.</p>
          </div>
          {canEdit && (
            <span className="campaign-group-autosave" role="status">
              {isSavingGroups ? (
                <Pending label="Saving groups" />
              ) : hasGroupChanges ? (
                groupsMessage ? (
                  'Not saved'
                ) : (
                  'Waiting to save...'
                )
              ) : (
                'Saved automatically'
              )}
            </span>
          )}
        </div>

        {campaignGroups.availableGroups.length === 0 ? (
          <div className="campaign-groups-empty">
            No groups have been created yet. Add groups from the People page first.
          </div>
        ) : (
          <>
            {campaignGroups.availableGroups.length > 8 && (
              <input
                className="form-control campaign-group-search"
                aria-label="Search campaign groups"
                placeholder="Search groups..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
            <div className="campaign-groups-grid">
              {campaignGroups.availableGroups
                .filter((group) => group.name.toLowerCase().includes(query))
                .map((group) => {
                  const count = activeCounts.get(group.id) ?? 0;
                  const locked = lockedGroups.has(group.id);
                  return (
                    <label className="campaign-group-option" key={group.id}>
                      <input
                        type="checkbox"
                        checked={selectedGroupIds.includes(group.id)}
                        disabled={
                          !canEdit ||
                          isSavingGroups ||
                          groupSaveBlocked ||
                          (selectedGroupIds.includes(group.id) && locked)
                        }
                        title={locked ? 'This group has issued evaluations and cannot be removed.' : undefined}
                        onChange={() => toggleGroup(group.id)}
                      />
                      <span>
                        <strong>{group.name}</strong>
                        <small>{employees ? countLabel(count, 'employee') : '— employees'}</small>
                        {group.description && <small>{group.description}</small>}
                        {locked && <small>Issued evaluations · group locked</small>}
                      </span>
                    </label>
                  );
                })}
            </div>
          </>
        )}

        <div className="campaign-groups-footer">
          <span>{countLabel(selectedGroupIds.length, 'group')} selected</span>
        </div>
        {groupsMessage !== '' && (
          <InlineMessage tone={messageTone(groupsMessage)} className="campaign-inline-message">
            {groupsMessage}
          </InlineMessage>
        )}
        {canEdit && groupSaveBlocked && (
          <p className="campaign-setup-guidance">
            Save or discard questionnaire, matrix and self-evaluation changes before changing campaign groups.
          </p>
        )}
        {canEdit && hasGroupChanges && !isSavingGroups && groupsMessage && (
          <div className="campaign-heading-actions">
            <button className="btn btn-secondary" type="button" disabled={groupSaveBlocked} onClick={onRetrySave}>
              Retry saving
            </button>
            <button className="btn btn-secondary" type="button" onClick={discardGroups}>
              Discard group changes
            </button>
          </div>
        )}
      </section>
      <CampaignGroupPreview
        employees={employees}
        selectedGroups={campaignGroups.availableGroups.filter((group) => selectedGroupIds.includes(group.id))}
        loading={employees === null && !peopleError}
        error={peopleError}
      />
      <div className="campaign-groups-next">
        <div>
          <strong>What happens next?</strong>
          <p>Group selections save automatically. Continue to plan who evaluates whom.</p>
          {hasGroupChanges && (
            <small role="status">
              {groupsMessage
                ? 'Group changes were not saved. Retry or discard them before continuing.'
                : 'Wait for automatic saving before continuing.'}
            </small>
          )}
        </div>
        <button
          className="btn btn-primary"
          type="button"
          disabled={
            !selectedGroupIds.length ||
            hasGroupChanges ||
            isSavingGroups ||
            !!groupsMessage ||
            isSetupPreviewLoading ||
            !!setupPreviewError
          }
          onClick={onContinue}
        >
          Continue to evaluation assignments <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
