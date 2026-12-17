import { useEffect, useState } from 'react';
import { useAppAuth } from '../../auth/useAppAuth';
import { useDemoAccount } from '../../auth/useDemoAccount';
import { ApiAccessError } from '../../auth/authenticated-api';
import AppLayout from '../layout/AppLayout';
import { parsePositiveInt, parseText, useUrlState } from '../../app/useUrlState';
import { useConfirm, useToast } from '../../components/feedback/feedback-context';
import { errorMessage } from '../../app/errors';
import {
  addGroupMember,
  createEmployee,
  createGroup,
  fetchPeople,
  importEmployees,
  importGroups,
  invitationErrorMessage,
  removeGroupMember,
  resendInvitation,
  updateEmployee,
  updateEmployeeSystemRole,
  updateGroup,
  type Employee,
  type EmployeeFormValues,
  type Group,
  type GroupFormValues,
  type NamedOption,
} from './people.api';
import '../hr-home/hr-home.css';
import '../hr-home/components/MetricsGrid.css';
import './people.css';
import { paginate, parseSort, type Sort, type SortKey } from './people-utils';
import { PeopleHeader, PeopleMetrics, PeopleTabs, type PeopleMetric, type PeopleTab } from './components/PeopleParts';
import { EmployeeTable, GroupTable, type EmployeeFilters } from './components/PeopleTables';
import { EmployeeDrawer, GroupDrawer } from './components/PeopleDrawers';
import { CompanyRolesModal, EmployeeModal, GroupModal, type ImportProblem } from './components/PeopleModals';

type People = { employees: Employee[]; groups: Group[]; companyRoles: NamedOption[]; systemRoles: NamedOption[] };
type Message = { employeeId: number; text: string } | null;

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export default function People() {
  const { state, retryAuth0, getAccessToken } = useAppAuth();
  const user = state.status === 'authenticated' ? state.user : null;
  const permissions = user?.permissions ?? [];
  const canManageGroups = permissions.includes('groups.manage');
  const canManageEmployees = permissions.includes('employees.manage') && canManageGroups;
  const canAssignRoles = permissions.includes('roles.assign');
  // The demo login can add people one by one, but not import them or send sign-in emails.
  const demoAccount = useDemoAccount();
  const canImportEmployees = canManageEmployees && !demoAccount;
  const confirm = useConfirm();
  const toast = useToast();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [companyRoles, setCompanyRoles] = useState<NamedOption[]>([]);
  const [systemRoles, setSystemRoles] = useState<NamedOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [employeeModal, setEmployeeModal] = useState<{ employee: Employee | null } | null>(null);
  const [groupModal, setGroupModal] = useState<{ group: Group | null; reopenDrawer: boolean } | null>(null);
  const [companyRolesOpen, setCompanyRolesOpen] = useState(false);

  const [savingSystemRole, setSavingSystemRole] = useState(false);
  const [systemRoleMessage, setSystemRoleMessage] = useState<Message>(null);
  const [sendingInvitation, setSendingInvitation] = useState(false);
  const [invitationMessage, setInvitationMessage] = useState<Message>(null);
  const [memberMessage, setMemberMessage] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState<number | null>(null);

  // Tab, filters, sorting, pages and the open drawer live in the URL, so links and refreshes keep the view.
  const url = useUrlState();
  const [tab, setTab] = url.field<PeopleTab>({
    key: 'tab',
    defaultValue: 'employees',
    parse: (raw) => (raw === 'groups' ? 'groups' : null),
    push: true,
  });
  const [sort, setSort] = url.field<Sort>({
    key: 'sort',
    defaultValue: { key: 'name', direction: 'asc' },
    parse: parseSort,
    serialize: (value) => `${value.key}-${value.direction}`,
  });
  const [employeePage, setEmployeePage] = url.field({ key: 'page', defaultValue: 1, parse: parsePositiveInt });
  const [groupPage, setGroupPage] = url.field({ key: 'group_page', defaultValue: 1, parse: parsePositiveInt });
  const [search, setSearch] = url.field({ key: 'q', defaultValue: '', parse: parseText });
  const [groupFilter, setGroupFilter] = url.field({ key: 'group', defaultValue: 'All groups', parse: parseText });
  const [statusFilter, setStatusFilter] = url.field({ key: 'status', defaultValue: 'All statuses', parse: parseText });
  const [groupSearch, setGroupSearch] = url.field({ key: 'group_q', defaultValue: '', parse: parseText });
  const openIdField = (key: string) => ({
    key,
    defaultValue: null,
    parse: parsePositiveInt,
    serialize: (value: number | null) => (value === null ? '' : String(value)),
    push: true,
  });
  const [selectedGroupId, setSelectedGroupId] = url.field<number | null>(openIdField('open_group'));
  const [selectedEmployeeId, setSelectedEmployeeId] = url.field<number | null>(openIdField('open_employee'));

  const selectedGroup = groups.find((group) => group.id === selectedGroupId) ?? null;
  const selectedEmployee = employees.find((employee) => employee.id === selectedEmployeeId) ?? null;

  function onAccessError(error: unknown) {
    if (error instanceof ApiAccessError) retryAuth0();
  }

  function applyPeople(people: People) {
    setEmployees(people.employees);
    setGroups(people.groups);
    setCompanyRoles(people.companyRoles);
    setSystemRoles(people.systemRoles);
    setSelectedEmployeeId(
      (current) => (people.employees.some((employee) => employee.id === current) ? current : null),
      { replace: true },
    );
    setSelectedGroupId((current) => (people.groups.some((group) => group.id === current) ? current : null), {
      replace: true,
    });
  }

  // A change that already succeeded must not look failed just because the reload afterwards failed.
  async function reload(done: string) {
    try {
      applyPeople(await fetchPeople(getAccessToken, new AbortController().signal));
      return true;
    } catch (error) {
      onAccessError(error);
      toast.warning(`${done}, but the list couldn’t refresh. Reload the page to see the latest data.`);
      return false;
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchPeople(getAccessToken, controller.signal)
      .then((people) => {
        if (!controller.signal.aborted) applyPeople(people);
      })
      .catch((error: unknown) => {
        onAccessError(error);
        if (!controller.signal.aborted)
          setLoadError(error instanceof ApiAccessError ? error.message : 'People data could not be loaded.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [getAccessToken]);

  const query = search.trim().toLowerCase();
  const shownEmployees = employees
    .filter(
      (employee) =>
        `${employee.name} ${employee.email} ${employee.role}`.toLowerCase().includes(query) &&
        (groupFilter === 'All groups' || employee.groups.includes(groupFilter)) &&
        (statusFilter === 'All statuses' || employee.status === statusFilter || employee.signIn === statusFilter),
    )
    .sort((a, b) => {
      const first = sort.key === 'groups' ? a.groups.join(', ') : a[sort.key];
      const second = sort.key === 'groups' ? b.groups.join(', ') : b[sort.key];
      return first.localeCompare(second, 'hu') * (sort.direction === 'asc' ? 1 : -1);
    });
  const shownGroups = groups.filter((group) =>
    `${group.name}${group.description}`.toLowerCase().includes(groupSearch.toLowerCase()),
  );

  const memberships = groups.reduce((sum, group) => sum + group.memberCount, 0);
  const largestSize = Math.max(0, ...groups.map((group) => group.memberCount));
  const largestGroups = groups.filter((group) => group.memberCount === largestSize);
  const metrics: PeopleMetric[] =
    tab === 'employees'
      ? [
          { label: 'Total employees', value: employees.length, context: `Across ${groups.length} groups` },
          {
            label: 'Active employees',
            value: employees.filter((employee) => employee.status === 'Active').length,
            context: 'Enabled accounts',
          },
          {
            label: 'Without a group',
            value: employees.filter((employee) => employee.groups.length === 0).length,
            context: 'No group assigned',
          },
          {
            label: 'Multiple groups',
            value: employees.filter((employee) => employee.groups.length > 1).length,
            context: 'In 2+ groups',
          },
        ]
      : [
          { label: 'Total groups', value: groups.length, context: 'Available for campaigns' },
          { label: 'Group memberships', value: memberships, context: 'Total member assignments' },
          {
            label: 'Empty groups',
            value: groups.filter((group) => group.memberCount === 0).length,
            context: 'No assigned members',
          },
          {
            label: 'Largest group',
            value: largestSize,
            context: largestGroups.length > 0 ? largestGroups.map((group) => group.name).join(', ') : '0 avg members',
          },
        ];

  function changeTab(next: PeopleTab) {
    setTab(next);
    setSelectedEmployeeId(null);
    setSelectedGroupId(null);
    setMemberMessage('');
  }

  function changeFilter(key: keyof EmployeeFilters, value: string) {
    ({ search: setSearch, group: setGroupFilter, status: setStatusFilter })[key](value);
    setEmployeePage(1);
  }

  function resetFilters() {
    setSearch('');
    setGroupFilter('All groups');
    setStatusFilter('All statuses');
    setEmployeePage(1);
  }

  function changeSort(key: SortKey) {
    setSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' }));
    setEmployeePage(1);
  }

  function openGroup(group: Group) {
    setSelectedGroupId(group.id);
    setMemberMessage('');
  }

  function closeGroupModal() {
    if (!groupModal?.reopenDrawer) setSelectedGroupId(null);
    setGroupModal(null);
    setMemberMessage('');
  }

  async function saveEmployee(form: EmployeeFormValues) {
    const editing = employeeModal?.employee ?? null;
    try {
      let done = `${form.name} saved`;
      let warning = '';
      if (editing === null) {
        const created = await createEmployee(getAccessToken, form);
        done = `${created.name} created and invited to sign in`;
        if (created.signIn === 'Invitation failed') {
          warning = `${created.name} was created, but the invitation wasn’t sent: ${invitationErrorMessage(created.invitationError)} You can resend it from their details.`;
        } else if (created.signIn !== 'Invited') {
          warning = `${created.name} was created. Sign-in invitations aren’t configured, so no email was sent.`;
        }
      } else {
        await updateEmployee(getAccessToken, editing.id, form);
      }
      const refreshed = await reload(warning ? `${form.name} created` : done);
      if (warning) toast.warning(warning);
      else if (refreshed) toast.success(done);
      setEmployeePage(1);
      setEmployeeModal(null);
      return '';
    } catch (error) {
      onAccessError(error);
      return errorMessage(error, 'Employee could not be saved.');
    }
  }

  async function importEmployeeFile(file: File): Promise<ImportProblem> {
    try {
      const result = await importEmployees(getAccessToken, file);
      if (result.errors.length > 0) {
        return {
          message: 'Employees were not imported. Fix the errors below and upload again.',
          errors: result.errors,
        };
      }
      const failed = result.invitationErrors.length;
      const done = `${plural(result.createdCount, 'employee')} imported`;
      const refreshed = await reload(done);
      if (failed) {
        toast.warning(
          `${done}, but ${plural(failed, 'invitation')} couldn’t be sent. You can resend them from each employee’s details.`,
        );
      } else if (refreshed) {
        toast.success(`${done}, ${plural(result.invitationsSent, 'invitation')} sent`);
      }
      setEmployeePage(1);
      setEmployeeModal(null);
      return null;
    } catch (error) {
      onAccessError(error);
      return { message: errorMessage(error, 'Employees could not be imported.'), errors: [] };
    }
  }

  async function saveGroup(form: GroupFormValues) {
    const editing = groupModal?.group ?? null;
    try {
      if (editing === null) await createGroup(getAccessToken, form);
      else await updateGroup(getAccessToken, editing.id, form);
      const done = `“${form.name}” ${editing === null ? 'created' : 'saved'}`;
      if (await reload(done)) toast.success(done);
      setGroupPage(1);
      closeGroupModal();
      return '';
    } catch (error) {
      onAccessError(error);
      return errorMessage(error, 'Group could not be saved.');
    }
  }

  async function importGroupFile(file: File): Promise<ImportProblem> {
    try {
      const result = await importGroups(getAccessToken, file);
      if (result.errors.length > 0) {
        return { message: 'Groups were not imported. Fix the errors below and upload again.', errors: result.errors };
      }
      const done = `${plural(result.createdCount, 'group')} imported`;
      if (await reload(done)) toast.success(done);
      setGroupPage(1);
      closeGroupModal();
      return null;
    } catch (error) {
      onAccessError(error);
      return { message: errorMessage(error, 'Groups could not be imported.'), errors: [] };
    }
  }

  async function addMember(groupId: number, employeeId: string) {
    if (addingMember) return false;
    if (employeeId === '') {
      setMemberMessage('Select an employee first.');
      return false;
    }
    setAddingMember(true);
    setMemberMessage('');
    try {
      await addGroupMember(getAccessToken, groupId, Number(employeeId));
      const employeeName = employees.find((item) => item.id === Number(employeeId))?.name ?? 'Employee';
      const groupName = groups.find((item) => item.id === groupId)?.name ?? 'the group';
      const done = `${employeeName} added to ${groupName}`;
      if (await reload(done)) toast.success(done);
      return true;
    } catch (error) {
      onAccessError(error);
      setMemberMessage(errorMessage(error, 'Employee could not be added to the group.'));
      return false;
    } finally {
      setAddingMember(false);
    }
  }

  async function removeMember(groupId: number, employeeId: number) {
    if (removingMemberId !== null) return;
    const group = groups.find((item) => item.id === groupId);
    const employee = employees.find((item) => item.id === employeeId);
    if (!group || !employee) return;
    const confirmed = await confirm({
      title: `Remove ${employee.name} from ${group.name}?`,
      message: 'They will no longer belong to this group. Campaigns that were already issued are not affected.',
      confirmLabel: 'Remove member',
      tone: 'danger',
    });
    if (!confirmed) return;
    setRemovingMemberId(employeeId);
    setMemberMessage('');
    try {
      await removeGroupMember(getAccessToken, groupId, employeeId);
      const done = `${employee.name} removed from ${group.name}`;
      if (await reload(done)) toast.success(done);
    } catch (error) {
      onAccessError(error);
      setMemberMessage(errorMessage(error, 'Employee could not be removed from the group.'));
    } finally {
      setRemovingMemberId(null);
    }
  }

  async function saveSystemRole(employee: Employee, roleId: number) {
    if (savingSystemRole) return false;
    const nextRole = systemRoles.find((role) => role.id === roleId)?.name ?? 'the selected role';
    const confirmed = await confirm({
      title: `Change ${employee.name}’s system role to ${nextRole}?`,
      message: `This changes what ${employee.name} can see and do in Mirra, from ${employee.systemRole ?? 'their current role'} to ${nextRole}. It applies the next time they load a page.`,
      confirmLabel: 'Change role',
    });
    if (!confirmed) return false;
    setSavingSystemRole(true);
    setSystemRoleMessage(null);
    try {
      const role = await updateEmployeeSystemRole(getAccessToken, employee.id, roleId);
      setEmployees((current) =>
        current.map((item) =>
          item.id === employee.id ? { ...item, systemRoleId: role.id, systemRole: role.name } : item,
        ),
      );
      toast.success(`${employee.name}’s system role changed to ${role.name}`);
      return true;
    } catch (error) {
      onAccessError(error);
      setSystemRoleMessage({
        employeeId: employee.id,
        text: errorMessage(error, 'The system role could not be changed.'),
      });
      return false;
    } finally {
      setSavingSystemRole(false);
    }
  }

  async function sendInvitation(employee: Employee) {
    if (sendingInvitation) return;
    setSendingInvitation(true);
    setInvitationMessage(null);
    try {
      const updated = await resendInvitation(getAccessToken, employee.id);
      setEmployees((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      if (updated.signIn === 'Invited') toast.success(`Invitation sent to ${updated.email}`);
      else setInvitationMessage({ employeeId: employee.id, text: invitationErrorMessage(updated.invitationError) });
    } catch (error) {
      onAccessError(error);
      setInvitationMessage({ employeeId: employee.id, text: errorMessage(error, 'The invitation could not be sent.') });
    } finally {
      setSendingInvitation(false);
    }
  }

  const isYou = (employee: Employee) =>
    user !== null && (employee.id === user.employee.id || (employee.userId !== null && employee.userId === user.id));
  const drawerEmployee = tab === 'employees' ? selectedEmployee : null;
  const drawerGroup = tab === 'groups' ? selectedGroup : null;

  return (
    <div className="people-page">
      <AppLayout activePage="people" pageClassName="">
        <main className="main">
          <PeopleHeader
            activeTab={tab}
            onAddEmployee={() => setEmployeeModal({ employee: null })}
            onAddGroup={() => {
              setMemberMessage('');
              setGroupModal({ group: null, reopenDrawer: false });
            }}
            canAddEmployee={canManageEmployees}
            canAddGroup={canManageGroups}
            onManageRoles={canManageEmployees ? () => setCompanyRolesOpen(true) : undefined}
          />
          <PeopleTabs activeTab={tab} onChange={changeTab} />
          <PeopleMetrics metrics={metrics} label={tab === 'employees' ? 'Employee metrics' : 'Group metrics'} />

          {tab === 'employees' && (
            <EmployeeTable
              employees={employees}
              groups={groups}
              shown={shownEmployees}
              page={paginate(shownEmployees, employeePage, 7)}
              filters={{ search, group: groupFilter, status: statusFilter }}
              onFilterChange={changeFilter}
              onResetFilters={resetFilters}
              sort={sort}
              onSort={changeSort}
              loading={loading}
              error={loadError}
              selectedId={selectedEmployee?.id ?? null}
              isYou={isYou}
              onOpen={(employee) => setSelectedEmployeeId(employee.id)}
              onEdit={canManageEmployees ? (employee) => setEmployeeModal({ employee }) : undefined}
              onPageChange={setEmployeePage}
            />
          )}

          {tab === 'groups' && (
            <GroupTable
              groups={groups}
              shown={shownGroups}
              page={paginate(shownGroups, groupPage, 5)}
              search={groupSearch}
              onSearchChange={(value) => {
                setGroupSearch(value);
                setGroupPage(1);
              }}
              loading={loading}
              error={loadError}
              selectedId={selectedGroup?.id ?? null}
              onOpen={openGroup}
              onEdit={
                canManageGroups
                  ? (group) => setGroupModal({ group, reopenDrawer: selectedGroupId === group.id })
                  : undefined
              }
              onPageChange={setGroupPage}
            />
          )}
        </main>
      </AppLayout>

      <EmployeeDrawer
        employee={drawerEmployee}
        systemRoles={systemRoles}
        canChangeSystemRole={
          canAssignRoles &&
          drawerEmployee !== null &&
          drawerEmployee.userId !== null &&
          drawerEmployee.id !== user?.employee.id
        }
        savingSystemRole={savingSystemRole}
        systemRoleMessage={systemRoleMessage}
        onDismissSystemRoleMessage={() => setSystemRoleMessage(null)}
        onSaveSystemRole={saveSystemRole}
        onEdit={canManageEmployees ? (employee) => setEmployeeModal({ employee }) : undefined}
        onSendInvitation={canManageEmployees && !demoAccount ? (employee) => void sendInvitation(employee) : undefined}
        sendingInvitation={sendingInvitation}
        invitationMessage={invitationMessage}
        onDismissInvitationMessage={() => setInvitationMessage(null)}
        onClose={() => setSelectedEmployeeId(null)}
      />

      <GroupDrawer
        group={drawerGroup}
        leaders={drawerGroup ? employees.filter((employee) => drawerGroup.leaderIds.includes(employee.id)) : []}
        members={drawerGroup ? employees.filter((employee) => employee.groups.includes(drawerGroup.name)) : []}
        available={drawerGroup ? employees.filter((employee) => !employee.groupIds.includes(drawerGroup.id)) : []}
        canManage={canManageGroups}
        removingMemberId={removingMemberId}
        onRemoveMember={(groupId, employeeId) => void removeMember(groupId, employeeId)}
        addingMember={addingMember}
        onAddMember={addMember}
        memberMessage={memberMessage}
        onMemberMessageClear={() => setMemberMessage('')}
        onEdit={(group) => setGroupModal({ group, reopenDrawer: selectedGroupId === group.id })}
        onClose={() => {
          setSelectedGroupId(null);
          setMemberMessage('');
        }}
      />

      {companyRolesOpen && (
        <CompanyRolesModal
          getAccessToken={getAccessToken}
          onRolesChange={setCompanyRoles}
          onAccessError={onAccessError}
          onClose={() => setCompanyRolesOpen(false)}
        />
      )}

      {employeeModal && (
        <EmployeeModal
          employee={employeeModal.employee}
          companyRoles={companyRoles}
          groups={groups}
          canImport={canImportEmployees}
          canAssignRoles={canAssignRoles}
          onSave={saveEmployee}
          onImport={importEmployeeFile}
          onClose={() => setEmployeeModal(null)}
        />
      )}

      {groupModal && (
        <GroupModal
          group={groupModal.group}
          employees={employees}
          canImport={!demoAccount}
          onSave={saveGroup}
          onImport={importGroupFile}
          onClose={closeGroupModal}
        />
      )}
    </div>
  );
}
