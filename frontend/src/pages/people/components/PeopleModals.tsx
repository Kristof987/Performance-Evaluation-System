import { useEffect, useState, type FormEvent } from 'react';
import Modal from '../../../components/Modal';
import InlineMessage from '../../../components/feedback/InlineMessage';
import LoadingState from '../../../components/feedback/LoadingState';
import Pending from '../../../components/feedback/Pending';
import { useConfirm, useToast } from '../../../components/feedback/feedback-context';
import type { AccessTokenGetter } from '../../../auth/authenticated-api';
import { errorMessage } from '../../../app/errors';
import { importFileProblem } from '../import-file';
import {
  deleteCompanyRole,
  fetchCompanyRoles,
  type CompanyRoleUsage,
  type Employee,
  type EmployeeFormValues,
  type Group,
  type GroupFormValues,
  type NamedOption,
} from '../people.api';
import { isEmptyDescription } from '../people-utils';
import { FieldError, ImportPanel } from './PeopleParts';
import { GroupMultiSelect } from './PeoplePickers';

export type ImportProblem = { message: string; errors: string[] } | null;

const employeeTemplateUrl = new URL('../../../resources/upload_employee_empty_template.xlsx', import.meta.url).href;
const groupTemplateUrl = new URL('../../../resources/upload_group_empty_template.xlsx', import.meta.url).href;
const NEW_ROLE = '__new__';

type EmployeeFormErrors = Partial<Record<keyof EmployeeFormValues, string>>;

function validateEmployeeForm(form: EmployeeFormValues): EmployeeFormErrors {
  const errors: EmployeeFormErrors = {};
  if (form.name.trim() === '') errors.name = 'Full name is required.';
  if (form.role.trim() === '') errors.role = 'Role is required.';
  if (form.email.trim() === '') errors.email = 'Email address is required.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter a valid email address.';
  return errors;
}

function useImport(onImport: (file: File) => Promise<ImportProblem>) {
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<{ message: string; errors: string[] }>({ message: '', errors: [] });
  const [busy, setBusy] = useState(false);

  async function upload() {
    if (busy) return;
    if (file === null) {
      setProblem({ message: 'Please choose an Excel file first.', errors: [] });
      return;
    }
    if (importFileProblem(file) !== '') {
      setProblem({ message: importFileProblem(file), errors: [] });
      return;
    }
    setBusy(true);
    setProblem({ message: '', errors: [] });
    const result = await onImport(file);
    if (result) setProblem(result);
    setBusy(false);
  }

  function choose(next: File | null) {
    setFile(next);
    setProblem({ message: '', errors: [] });
  }

  return { file, problem, busy, upload, choose };
}

function Tabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<[T, string] | false>;
  onChange: (tab: T) => void;
}) {
  return (
    <div className="add-tabs">
      {options.map(
        (option) =>
          option && (
            <button
              key={option[0]}
              className={`add-tab${value === option[0] ? ' active' : ''}`}
              type="button"
              onClick={() => onChange(option[0])}
            >
              {option[1]}
            </button>
          ),
      )}
    </div>
  );
}

export function EmployeeModal({
  employee,
  companyRoles,
  groups,
  canImport,
  canAssignRoles,
  onSave,
  onImport,
  onClose,
}: {
  employee: Employee | null;
  companyRoles: NamedOption[];
  groups: Group[];
  canImport: boolean;
  canAssignRoles: boolean;
  onSave: (form: EmployeeFormValues) => Promise<string>;
  onImport: (file: File) => Promise<ImportProblem>;
  onClose: () => void;
}) {
  const editing = employee !== null;
  const [tab, setTab] = useState<'manual' | 'excel'>('manual');
  const [form, setForm] = useState<EmployeeFormValues>(
    employee
      ? { name: employee.name, role: employee.role, email: employee.email, groupIds: employee.groupIds }
      : { name: '', role: '', email: '', groupIds: [] },
  );
  const [isNewRole, setIsNewRole] = useState(false);
  const [errors, setErrors] = useState<EmployeeFormErrors>({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const upload = useImport(onImport);
  const emailLocked = employee?.signInLinked ?? false;

  function update<K extends keyof EmployeeFormValues>(key: K, value: EmployeeFormValues[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setMessage('');
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const found = validateEmployeeForm(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setMessage('Review the highlighted fields.');
      return;
    }
    setSaving(true);
    setMessage('');
    const error = await onSave({ ...form, name: form.name.trim(), role: form.role.trim(), email: form.email.trim() });
    setSaving(false);
    setMessage(error);
  }

  return (
    <Modal
      id="employee-modal"
      busy={saving || upload.busy}
      onClose={onClose}
      title={editing ? 'Edit employee' : 'Add employee'}
      description={
        editing
          ? 'Update employee details and group memberships.'
          : 'Add one employee manually or upload multiple employees from Excel.'
      }
    >
      <div className="modal-body">
        {!editing && (
          <Tabs
            value={tab}
            onChange={setTab}
            options={[['manual', 'Manual entry'], canImport && ['excel', 'Excel upload']]}
          />
        )}
        <div className={`panel${tab === 'manual' ? ' active' : ''}`} id="manualPanel">
          <form onSubmit={submit}>
            <div className="form-grid">
              <div className="form-field field">
                <label className="form-label">
                  Full name <span aria-hidden="true">*</span>
                </label>
                <input
                  className="form-control"
                  placeholder="e.g. Anna Molnár"
                  value={form.name}
                  onChange={(event) => update('name', event.target.value)}
                  aria-invalid={errors.name ? true : undefined}
                />
                <FieldError message={errors.name} />
              </div>
              <div className="form-field field">
                <label className="form-label" htmlFor="employeeRoleSelect">
                  Role <span aria-hidden="true">*</span>
                </label>
                {companyRoles.length > 0 && (
                  <select
                    className="form-control"
                    id="employeeRoleSelect"
                    value={isNewRole ? NEW_ROLE : form.role}
                    onChange={(event) => {
                      const creating = event.target.value === NEW_ROLE;
                      setIsNewRole(creating);
                      update('role', creating ? '' : event.target.value);
                    }}
                    aria-invalid={errors.role && !isNewRole ? true : undefined}
                  >
                    <option value="" disabled>
                      Choose a role…
                    </option>
                    {form.role !== '' && !isNewRole && !companyRoles.some((role) => role.name === form.role) && (
                      <option value={form.role}>{form.role}</option>
                    )}
                    {companyRoles.map((role) => (
                      <option key={role.id} value={role.name}>
                        {role.name}
                      </option>
                    ))}
                    <option value={NEW_ROLE}>+ New role…</option>
                  </select>
                )}
                {(isNewRole || companyRoles.length === 0) && (
                  <input
                    className="form-control people-new-role-input"
                    id={companyRoles.length === 0 ? 'employeeRoleSelect' : undefined}
                    placeholder="e.g. Engineering Manager"
                    aria-label="New role name"
                    autoFocus={isNewRole}
                    value={form.role}
                    onChange={(event) => update('role', event.target.value)}
                    aria-invalid={errors.role ? true : undefined}
                  />
                )}
                <FieldError message={errors.role} />
              </div>
              <div className="form-field field full">
                <label className="form-label">
                  Email address <span aria-hidden="true">*</span>
                </label>
                <input
                  className="form-control"
                  type="email"
                  placeholder="anna.molnar@company.com"
                  value={form.email}
                  disabled={emailLocked}
                  aria-describedby={emailLocked ? 'employee-email-locked' : undefined}
                  onChange={(event) => update('email', event.target.value)}
                  aria-invalid={errors.email ? true : undefined}
                />
                {emailLocked && (
                  <small id="employee-email-locked" className="people-field-note">
                    The email cannot be changed after the sign-in account is created.
                  </small>
                )}
                <FieldError message={errors.email} />
              </div>
              <div className="form-field field full">
                <label className="form-label">Groups</label>
                <GroupMultiSelect
                  groups={groups}
                  selectedGroupIds={form.groupIds}
                  onChange={(groupIds) => {
                    setForm((current) => ({ ...current, groupIds }));
                    setMessage('');
                  }}
                />
              </div>
            </div>
            {message !== '' && <InlineMessage tone="error">{message}</InlineMessage>}
            <div className="modal-actions">
              <button
                className="btn btn-secondary people-button"
                type="button"
                id="cancelManual"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
              <button className="btn btn-primary people-button" type="submit" disabled={saving}>
                {saving ? <Pending label="Saving" /> : editing ? 'Update employee' : 'Save employee'}
              </button>
            </div>
          </form>
        </div>
        {!editing && canImport && (
          <div className={`panel${tab === 'excel' ? ' active' : ''}`} id="excelPanel">
            <ImportPanel
              title="Upload Excel file"
              description={`Use the .xlsx template: name, email, company role and system role, one employee per row. ${canAssignRoles ? 'Leave the system role empty to add people as Employee.' : 'Leave the system role empty: people are added as Employee, and only users allowed to assign roles can choose another one.'} Its Instructions sheet explains each column. Up to 1000 rows, 2 MB.`}
              file={upload.file}
              message={upload.problem.message}
              errors={upload.problem.errors}
              templateUrl={employeeTemplateUrl}
              templateName="upload_employee_empty_template.xlsx"
              uploadLabel="Upload employees"
              uploadingLabel="Uploading..."
              isUploading={upload.busy}
              onFileChange={upload.choose}
              onUpload={upload.upload}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}

export function GroupModal({
  group,
  employees,
  canImport,
  onSave,
  onImport,
  onClose,
}: {
  group: Group | null;
  employees: Employee[];
  canImport: boolean;
  onSave: (form: GroupFormValues) => Promise<string>;
  onImport: (file: File) => Promise<ImportProblem>;
  onClose: () => void;
}) {
  const editing = group !== null;
  const [tab, setTab] = useState<'manual' | 'excel'>('manual');
  const [form, setForm] = useState<GroupFormValues>(
    group
      ? {
          name: group.name,
          description: isEmptyDescription(group.description) ? '' : group.description,
          leaderIds: group.leaderIds,
        }
      : { name: '', description: '', leaderIds: [] },
  );
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const upload = useImport(onImport);
  const leaderOptions = employees
    .filter((employee) => employee.status === 'Active' || form.leaderIds.includes(employee.id))
    .map((employee) => ({ id: employee.id, name: employee.name }));

  function update<K extends keyof GroupFormValues>(key: K, value: GroupFormValues[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setMessage('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (form.name.trim() === '') {
      setMessage('Group name is required.');
      return;
    }
    setSaving(true);
    setMessage('');
    const error = await onSave({
      name: form.name.trim(),
      description: form.description.trim(),
      leaderIds: form.leaderIds,
    });
    setSaving(false);
    setMessage(error);
  }

  return (
    <Modal
      id="group-modal"
      className="group-modal"
      busy={saving || upload.busy}
      onClose={onClose}
      title={editing ? 'Edit group' : 'Add group'}
      description={editing ? 'Update group name and description.' : 'Create a new group in your organization.'}
    >
      <div className="modal-body">
        {!editing && (
          <Tabs
            value={tab}
            onChange={setTab}
            options={[['manual', 'Manual entry'], canImport && ['excel', 'Excel import']]}
          />
        )}
        <div className={`panel${tab === 'manual' ? ' active' : ''}`} id="groupManualPanel">
          <form onSubmit={submit}>
            <div className="form-grid group-form-grid">
              <div className="form-field field full">
                <label className="form-label">
                  Group name <span aria-hidden="true">*</span>
                </label>
                <input
                  className="form-control"
                  id="groupNameInput"
                  placeholder="e.g. Engineering"
                  value={form.name}
                  onChange={(event) => update('name', event.target.value)}
                />
              </div>
              <div className="form-field field full">
                <label className="form-label">
                  Description <span className="optional-label">optional</span>
                </label>
                <textarea
                  className="form-control"
                  id="groupDescriptionInput"
                  placeholder="Describe the purpose of this group..."
                  value={form.description}
                  onChange={(event) => update('description', event.target.value)}
                />
              </div>
              <div className="form-field field full">
                <label className="form-label">
                  Leaders <span className="optional-label">optional</span>
                </label>
                <GroupMultiSelect
                  groups={leaderOptions}
                  selectedGroupIds={form.leaderIds}
                  onChange={(leaderIds) => update('leaderIds', leaderIds)}
                  noun="leaders"
                />
                <small className="people-field-note">
                  Leaders see this group's reports, even if they are not members.
                </small>
              </div>
            </div>
            {message !== '' && <InlineMessage tone="error">{message}</InlineMessage>}
            <div className="modal-actions">
              <button
                className="btn btn-secondary people-button"
                type="button"
                id="cancelGroups"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
              <button className="btn btn-primary people-button" type="submit" disabled={saving}>
                {saving ? <Pending label="Saving" /> : editing ? 'Save changes' : 'Create group'}
              </button>
            </div>
          </form>
        </div>
        {!editing && canImport && (
          <div className={`panel${tab === 'excel' ? ' active' : ''}`} id="groupExcelPanel">
            <ImportPanel
              title="Import groups from Excel"
              description="Use the .xlsx template: group name and an optional description, one group per row. Its Instructions sheet explains the rules. Up to 1000 rows, 2 MB."
              file={upload.file}
              message={upload.problem.message}
              errors={upload.problem.errors}
              templateUrl={groupTemplateUrl}
              templateName="upload_group_empty_template.xlsx"
              uploadLabel="Import groups"
              uploadingLabel="Importing..."
              isUploading={upload.busy}
              onFileChange={upload.choose}
              onUpload={upload.upload}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}

export function CompanyRolesModal({
  getAccessToken,
  onRolesChange,
  onAccessError,
  onClose,
}: {
  getAccessToken: AccessTokenGetter;
  onRolesChange: (roles: NamedOption[]) => void;
  onAccessError: (error: unknown) => void;
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [usage, setUsage] = useState<CompanyRoleUsage[] | null>(null);
  const [message, setMessage] = useState('');
  const [removingId, setRemovingId] = useState<number | null>(null);
  const roles = usage?.filter((role) => !role.archived) ?? [];

  function apply(next: CompanyRoleUsage[]) {
    setUsage(next);
    onRolesChange(next.filter((role) => !role.archived).map((role) => ({ id: role.id, name: role.name })));
  }

  useEffect(() => {
    let cancelled = false;
    fetchCompanyRoles(getAccessToken)
      .then((next) => {
        if (!cancelled) apply(next);
      })
      .catch((error: unknown) => {
        onAccessError(error);
        if (!cancelled) setMessage(errorMessage(error, 'Company roles could not be loaded.'));
      });
    return () => {
      cancelled = true;
    };
    // Loaded once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function remove(role: CompanyRoleUsage) {
    if (removingId !== null) return;
    const archive = role.used_in_campaigns;
    const confirmed = await confirm(
      archive
        ? {
            title: `Archive “${role.name}”?`,
            message:
              'Past campaigns refer to this role, so it is archived instead of deleted: it disappears from the role list, but earlier reports keep showing it.',
            confirmLabel: 'Archive role',
          }
        : {
            title: `Delete “${role.name}”?`,
            message: 'No employee or campaign uses this role. It will be deleted permanently.',
            confirmLabel: 'Delete role',
            tone: 'danger',
          },
    );
    if (!confirmed) return;
    setRemovingId(role.id);
    setMessage('');
    try {
      apply(await deleteCompanyRole(getAccessToken, role.id));
      toast.success(archive ? `“${role.name}” archived` : `“${role.name}” deleted`);
    } catch (error) {
      onAccessError(error);
      setMessage(errorMessage(error, 'The company role could not be removed.'));
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <Modal
      id="company-roles"
      title="Company roles"
      closeLabel="Close company roles"
      onClose={onClose}
      description="A role in use by employees cannot be removed. Roles that past campaigns refer to are archived, so their reports keep the name."
    >
      <div className="modal-body">
        {message !== '' && (
          <InlineMessage tone="error" className="people-inline-message">
            {message}
          </InlineMessage>
        )}
        {usage === null && message === '' && <LoadingState variant="section" label="Loading company roles" />}
        {usage !== null && roles.length === 0 && <p className="people-empty-inline">No company roles yet.</p>}
        {usage !== null && (
          <ul className="people-role-list">
            {roles.map((role) => (
              <li key={role.id}>
                <div>
                  <strong>{role.name}</strong>
                  <span>
                    {role.employee_count} {role.employee_count === 1 ? 'employee' : 'employees'}
                    {role.used_in_campaigns ? ' · used in campaigns' : ''}
                  </span>
                </div>
                <button
                  className="btn btn-secondary people-button danger-action"
                  type="button"
                  disabled={role.employee_count > 0 || removingId !== null}
                  title={role.employee_count > 0 ? 'Move its employees to another role first.' : undefined}
                  onClick={() => void remove(role)}
                >
                  {removingId === role.id ? (
                    <Pending label="Removing" />
                  ) : role.used_in_campaigns ? (
                    'Archive'
                  ) : (
                    'Delete'
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
