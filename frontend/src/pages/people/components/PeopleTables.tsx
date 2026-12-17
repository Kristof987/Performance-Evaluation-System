import Avatar from '../../../components/Avatar';
import Pagination from '../../../components/Pagination';
import InlineMessage from '../../../components/feedback/InlineMessage';
import LoadingState from '../../../components/feedback/LoadingState';
import type { Employee, Group } from '../people.api';
import { SORT_COLUMNS, isEmptyDescription, onRowKey, type Page, type Sort, type SortKey } from '../people-utils';
import { SignInBadge } from './PeopleParts';

function ListState({
  loading,
  error,
  loadingLabel,
  total,
  shown,
  emptyText,
  noMatchText,
}: {
  loading: boolean;
  error: string;
  loadingLabel: string;
  total: number;
  shown: number;
  emptyText: string;
  noMatchText: string;
}) {
  if (!loading && !error && shown > 0) return null;
  return (
    <div className="people-empty-log">
      {loading && <LoadingState variant="section" label={loadingLabel} />}
      {!loading && error && <InlineMessage tone="error">{error}</InlineMessage>}
      {!loading && !error && (total === 0 ? emptyText : noMatchText)}
    </div>
  );
}

function ResetButton({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <button
      className={`btn btn-secondary${active ? '' : ' people-reset-subtle'}`}
      type="button"
      onClick={onClick}
      disabled={!active}
    >
      Reset
    </button>
  );
}

export type EmployeeFilters = { search: string; group: string; status: string };

export function EmployeeTable({
  employees,
  groups,
  shown,
  page,
  filters,
  onFilterChange,
  onResetFilters,
  sort,
  onSort,
  loading,
  error,
  selectedId,
  isYou,
  onOpen,
  onEdit,
  onPageChange,
}: {
  employees: Employee[];
  groups: Group[];
  shown: Employee[];
  page: Page<Employee>;
  filters: EmployeeFilters;
  onFilterChange: (key: keyof EmployeeFilters, value: string) => void;
  onResetFilters: () => void;
  sort: Sort;
  onSort: (key: SortKey) => void;
  loading: boolean;
  error: string;
  selectedId: number | null;
  isYou: (employee: Employee) => boolean;
  onOpen: (employee: Employee) => void;
  onEdit?: (employee: Employee) => void;
  onPageChange: (page: number) => void;
}) {
  const filtersActive =
    filters.search.trim() !== '' || filters.group !== 'All groups' || filters.status !== 'All statuses';
  return (
    <section className="workspace">
      <div>
        <div className="card toolbar">
          <input
            className="form-control"
            placeholder="Search name, email or role…"
            value={filters.search}
            onChange={(event) => onFilterChange('search', event.target.value)}
          />
          <select
            className="form-control"
            value={filters.group}
            onChange={(event) => onFilterChange('group', event.target.value)}
          >
            <option>All groups</option>
            {groups.map((group) => (
              <option key={group.id}>{group.name}</option>
            ))}
          </select>
          <select
            className="form-control"
            value={filters.status}
            onChange={(event) => onFilterChange('status', event.target.value)}
          >
            <option>All statuses</option>
            <optgroup label="Employment">
              <option>Active</option>
              <option>Inactive</option>
            </optgroup>
            <optgroup label="Sign-in">
              <option>Signed in</option>
              <option>Invited</option>
              <option>Invitation failed</option>
              <option>Not invited</option>
            </optgroup>
          </select>
          <ResetButton active={filtersActive} onClick={onResetFilters} />
        </div>

        <div className="card table-card">
          <table className="table people-employee-table">
            <thead>
              <tr>
                {SORT_COLUMNS.map(([key, label]) => (
                  <th key={key}>
                    <button
                      className={sort.key === key ? `active${sort.direction === 'asc' ? ' asc' : ''}` : ''}
                      type="button"
                      onClick={() => onSort(key)}
                    >
                      {label}
                    </button>
                  </th>
                ))}
                <th></th>
              </tr>
            </thead>
            <tbody id="employeeRows">
              {!loading &&
                !error &&
                page.items.map((employee) => (
                  <tr
                    key={employee.id}
                    className={selectedId === employee.id ? 'people-selected-row' : ''}
                    tabIndex={0}
                    aria-selected={selectedId === employee.id}
                    onClick={() => onOpen(employee)}
                    onKeyDown={(event) => onRowKey(event, () => onOpen(employee))}
                  >
                    <td>
                      <div className="person">
                        <Avatar className="mini" name={employee.name} photo={employee.photo} />
                        <div>
                          <div className="people-person-name">
                            <strong>{employee.name}</strong>
                            {isYou(employee) && <span className="badge badge-neutral people-you-badge">You</span>}
                          </div>
                          <span>{employee.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>{employee.role}</td>
                    <td>
                      <div className="badges">
                        {employee.groups.length > 0 ? (
                          employee.groups.map((name) => (
                            <span key={name} className="badge badge-primary people-group-badge">
                              {name}
                            </span>
                          ))
                        ) : (
                          <span className="badge badge-warning people-status">No group</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge ${employee.status === 'Active' ? 'badge-success' : 'badge-warning'} people-status`}
                      >
                        {employee.status}
                      </span>
                    </td>
                    <td>
                      <SignInBadge employee={employee} />
                    </td>
                    <td>
                      {onEdit && (
                        <button
                          className="link people-link-button"
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onEdit(employee);
                          }}
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          <ListState
            loading={loading}
            error={error}
            loadingLabel="Loading people"
            total={employees.length}
            shown={shown.length}
            emptyText="No employees have been added yet."
            noMatchText="No employees match the current filters."
          />
          <Pagination pagination={page} total={shown.length} noun="employees" onPageChange={onPageChange} />
        </div>
      </div>
    </section>
  );
}

export function GroupTable({
  groups,
  shown,
  page,
  search,
  onSearchChange,
  loading,
  error,
  selectedId,
  onOpen,
  onEdit,
  onPageChange,
}: {
  groups: Group[];
  shown: Group[];
  page: Page<Group>;
  search: string;
  onSearchChange: (value: string) => void;
  loading: boolean;
  error: string;
  selectedId: number | null;
  onOpen: (group: Group) => void;
  onEdit?: (group: Group) => void;
  onPageChange: (page: number) => void;
}) {
  return (
    <section className="workspace">
      <div>
        <div className="card toolbar">
          <input
            className="form-control"
            id="groupPageSearch"
            value={search}
            placeholder="Search groups..."
            onChange={(event) => onSearchChange(event.target.value)}
          />
          <ResetButton active={search.trim() !== ''} onClick={() => onSearchChange('')} />
        </div>

        <div className="card table-card">
          <table className="table people-group-table">
            <thead>
              <tr>
                <th>Group</th>
                <th>Description</th>
                <th>Members</th>
                <th></th>
              </tr>
            </thead>
            <tbody id="groupRows">
              {!loading &&
                !error &&
                page.items.map((group) => (
                  <tr
                    key={group.id}
                    className={selectedId === group.id ? 'people-selected-row' : ''}
                    tabIndex={0}
                    aria-selected={selectedId === group.id}
                    onClick={() => onOpen(group)}
                    onKeyDown={(event) => onRowKey(event, () => onOpen(group))}
                  >
                    <td>
                      <button
                        className={`group-table-button${selectedId === group.id ? ' active' : ''}`}
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(group);
                        }}
                      >
                        {group.name}
                      </button>
                    </td>
                    <td className="people-muted-cell">
                      {isEmptyDescription(group.description) ? '—' : group.description}
                    </td>
                    <td className="people-count-cell">{group.memberCount}</td>
                    <td>
                      {onEdit && (
                        <button
                          className="link people-link-button"
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onEdit(group);
                          }}
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          <ListState
            loading={loading}
            error={error}
            loadingLabel="Loading groups"
            total={groups.length}
            shown={shown.length}
            emptyText="No groups have been added yet."
            noMatchText="No groups match the current filters."
          />
          <Pagination pagination={page} total={shown.length} noun="groups" onPageChange={onPageChange} />
        </div>
      </div>
    </section>
  );
}
