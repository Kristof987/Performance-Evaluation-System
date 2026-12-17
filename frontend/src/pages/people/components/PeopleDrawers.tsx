import { useState, type ReactNode } from 'react';
import Avatar from '../../../components/Avatar';
import InlineMessage from '../../../components/feedback/InlineMessage';
import Pending from '../../../components/feedback/Pending';
import { useDates } from '../../../app/dates';
import { invitationErrorMessage, type Employee, type Group, type NamedOption } from '../people.api';
import { isEmptyDescription } from '../people-utils';
import { DetailDrawer, SignInBadge } from './PeopleParts';
import { EmployeeCombobox } from './PeoplePickers';

type Message = { employeeId: number; text: string } | null;

export function EmployeeDrawer({
  employee,
  systemRoles,
  canChangeSystemRole,
  savingSystemRole,
  systemRoleMessage,
  onDismissSystemRoleMessage,
  onSaveSystemRole,
  onEdit,
  onSendInvitation,
  sendingInvitation,
  invitationMessage,
  onDismissInvitationMessage,
  onClose,
}: {
  employee: Employee | null;
  systemRoles: NamedOption[];
  canChangeSystemRole: boolean;
  savingSystemRole: boolean;
  systemRoleMessage: Message;
  onDismissSystemRoleMessage: () => void;
  onSaveSystemRole: (employee: Employee, roleId: number) => Promise<boolean>;
  onEdit?: (employee: Employee) => void;
  onSendInvitation?: (employee: Employee) => void;
  sendingInvitation: boolean;
  invitationMessage: Message;
  onDismissInvitationMessage: () => void;
  onClose: () => void;
}) {
  const dates = useDates();
  const [roleDraft, setRoleDraft] = useState<{ employeeId: number; roleId: number } | null>(null);
  const draft = employee && roleDraft?.employeeId === employee.id ? roleDraft.roleId : null;

  return (
    <DetailDrawer isOpen={employee !== null} title="Employee details" titleId="employeeDetailsTitle" onClose={onClose}>
      {employee && (
        <div className="people-detail-stack">
          <div className="person people-detail-person">
            <Avatar className="mini" name={employee.name} photo={employee.photo} />
            <div>
              <strong>{employee.name}</strong>
              <span>{employee.email}</span>
            </div>
          </div>

          <dl className="people-detail-list">
            <div>
              <dt>Role</dt>
              <dd>{employee.role}</dd>
            </div>
            <div>
              <dt>System role</dt>
              <dd>
                {canChangeSystemRole && employee.systemRoleId !== null ? (
                  <div className="people-system-role">
                    <select
                      className="form-control"
                      aria-label={`System role of ${employee.name}`}
                      value={draft ?? employee.systemRoleId}
                      disabled={savingSystemRole}
                      onChange={(event) => {
                        onDismissSystemRoleMessage();
                        setRoleDraft({ employeeId: employee.id, roleId: Number(event.target.value) });
                      }}
                    >
                      {systemRoles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                    </select>
                    {draft !== null && draft !== employee.systemRoleId && (
                      <button
                        className="btn btn-primary people-button"
                        type="button"
                        disabled={savingSystemRole}
                        onClick={() =>
                          void onSaveSystemRole(employee, draft).then((saved) => {
                            if (saved) setRoleDraft(null);
                          })
                        }
                      >
                        {savingSystemRole ? <Pending label="Saving" /> : 'Save'}
                      </button>
                    )}
                  </div>
                ) : (
                  (employee.systemRole ?? '—')
                )}
                {systemRoleMessage?.employeeId === employee.id && (
                  <InlineMessage tone="error" className="people-inline-message" onDismiss={onDismissSystemRoleMessage}>
                    {systemRoleMessage.text}
                  </InlineMessage>
                )}
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{employee.status}</dd>
            </div>
            <div>
              <dt>Sign-in</dt>
              <dd>
                <SignInBadge employee={employee} />
                {employee.signIn === 'Invited' && employee.invitationSentAt && (
                  <small className="people-signin-detail">
                    Invitation sent {dates.dateTime(employee.invitationSentAt)}
                  </small>
                )}
                {employee.signIn === 'Invitation failed' && (
                  <small className="people-signin-detail">{invitationErrorMessage(employee.invitationError)}</small>
                )}
              </dd>
            </div>
            <div>
              <dt>Groups</dt>
              <dd>{employee.groups.length > 0 ? employee.groups.join(' · ') : 'No group assigned'}</dd>
            </div>
          </dl>

          {onEdit && (
            <button
              className="btn btn-secondary people-button people-drawer-action"
              type="button"
              onClick={() => onEdit(employee)}
            >
              Edit employee
            </button>
          )}
          {onSendInvitation && employee.status === 'Active' && employee.signIn !== 'Signed in' && (
            <button
              className="btn btn-secondary people-button people-drawer-action"
              type="button"
              disabled={sendingInvitation}
              onClick={() => onSendInvitation(employee)}
            >
              {sendingInvitation ? (
                <Pending label="Sending" />
              ) : employee.signIn === 'Not invited' ? (
                'Send invitation'
              ) : (
                'Resend invitation'
              )}
            </button>
          )}
          {invitationMessage?.employeeId === employee.id && (
            <InlineMessage tone="error" className="people-inline-message" onDismiss={onDismissInvitationMessage}>
              {invitationMessage.text}
            </InlineMessage>
          )}
        </div>
      )}
    </DetailDrawer>
  );
}

function PersonRow({ employee, children }: { employee: Employee; children?: ReactNode }) {
  return (
    <div className="people-member-row">
      <div className="person">
        <Avatar className="mini" name={employee.name} photo={employee.photo} />
        <div>
          <strong>{employee.name}</strong>
          <span>{employee.role}</span>
        </div>
      </div>
      {children}
    </div>
  );
}

export function GroupDrawer({
  group,
  leaders,
  members,
  available,
  canManage,
  removingMemberId,
  onRemoveMember,
  addingMember,
  onAddMember,
  memberMessage,
  onMemberMessageClear,
  onEdit,
  onClose,
}: {
  group: Group | null;
  leaders: Employee[];
  members: Employee[];
  available: Employee[];
  canManage: boolean;
  removingMemberId: number | null;
  onRemoveMember: (groupId: number, employeeId: number) => void;
  addingMember: boolean;
  onAddMember: (groupId: number, employeeId: string) => Promise<boolean>;
  memberMessage: string;
  onMemberMessageClear: () => void;
  onEdit: (group: Group) => void;
  onClose: () => void;
}) {
  const [pick, setPick] = useState({ groupId: 0, employeeId: '', search: '' });
  const current = group && pick.groupId === group.id ? pick : { employeeId: '', search: '' };
  const pickedId = current.employeeId;

  function update(change: Partial<typeof pick>) {
    if (group) setPick({ ...current, groupId: group.id, ...change });
  }

  return (
    <DetailDrawer
      isOpen={group !== null}
      title={group?.name ?? 'Group details'}
      titleId="groupDetailsTitle"
      onClose={() => {
        setPick({ groupId: 0, employeeId: '', search: '' });
        onClose();
      }}
    >
      {group && (
        <div className="people-detail-stack">
          <div className="people-group-summary">
            <span>Group details</span>
            <p>{isEmptyDescription(group.description) ? 'No description' : group.description}</p>
          </div>

          <section className="people-drawer-section">
            <div className="people-section-head">
              <h3>Leaders</h3>
              <span>See this group's reports</span>
            </div>
            {leaders.length > 0 ? (
              <div className="people-member-list">
                {leaders.map((employee) => (
                  <PersonRow key={employee.id} employee={employee} />
                ))}
              </div>
            ) : (
              <div className="people-empty-inline">No leader assigned.</div>
            )}
          </section>

          <section className="people-drawer-section">
            <div className="people-section-head">
              <h3>Members</h3>
              <span>
                {members.length} employee{members.length === 1 ? '' : 's'}
              </span>
            </div>
            {members.length > 0 ? (
              <div className="people-member-list" id="groupPageMembers">
                {members.map((employee) => (
                  <PersonRow key={employee.id} employee={employee}>
                    {canManage && (
                      <button
                        className="link people-link-button people-remove-button"
                        type="button"
                        onClick={() => onRemoveMember(group.id, employee.id)}
                        disabled={removingMemberId === employee.id}
                        aria-label={`Remove ${employee.name} from ${group.name}`}
                      >
                        {removingMemberId === employee.id ? <Pending label="Removing" /> : 'Remove'}
                      </button>
                    )}
                  </PersonRow>
                ))}
              </div>
            ) : (
              <div className="people-empty-inline">No employees in this group yet.</div>
            )}
          </section>

          {canManage && (
            <section className="people-drawer-section people-member-add">
              <div>
                <strong>Add member</strong>
                <span>Select an employee who is not already in this group.</span>
              </div>
              <EmployeeCombobox
                employees={available}
                selectedEmployeeId={pickedId}
                search={current.search}
                onSearchChange={(search) => update({ search })}
                onSelect={(employeeId) => {
                  update({ employeeId });
                  onMemberMessageClear();
                }}
              />
              <button
                className="btn btn-primary people-button"
                type="button"
                disabled={addingMember || pickedId === ''}
                onClick={() =>
                  void onAddMember(group.id, pickedId).then((added) => {
                    if (added) update({ employeeId: '', search: '' });
                  })
                }
              >
                {addingMember ? <Pending label="Adding" /> : 'Add to group'}
              </button>
              {memberMessage !== '' && <InlineMessage tone="error">{memberMessage}</InlineMessage>}
            </section>
          )}

          {canManage && (
            <button
              className="btn btn-secondary people-button people-drawer-action"
              type="button"
              onClick={() => onEdit(group)}
            >
              Edit group details
            </button>
          )}
        </div>
      )}
    </DetailDrawer>
  );
}
