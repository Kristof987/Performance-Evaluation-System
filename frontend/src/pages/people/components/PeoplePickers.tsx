import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { Employee } from '../people.api';

function viewportPosition(anchor: HTMLElement): CSSProperties {
  const margin = 14,
    gap = 6,
    preferredMaxHeight = 240,
    minimumUsefulHeight = 120;
  const rect = anchor.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom - margin - gap;
  const spaceAbove = rect.top - margin - gap;
  const openDown = spaceBelow >= minimumUsefulHeight || spaceBelow >= spaceAbove;
  const maxHeight = Math.min(preferredMaxHeight, Math.max(minimumUsefulHeight, openDown ? spaceBelow : spaceAbove));
  const width = Math.min(rect.width, window.innerWidth - margin * 2);
  const left = Math.min(Math.max(margin, rect.left), Math.max(margin, window.innerWidth - margin - width));
  const top = openDown
    ? Math.min(rect.bottom + gap, window.innerHeight - margin - maxHeight)
    : Math.max(margin, rect.top - gap - maxHeight);
  return { left, maxHeight, position: 'fixed', top, width };
}

/**
 * Shared behaviour of the searchable pickers: the option list opens in a portal positioned at the field,
 * closes on an outside click or Escape, and the arrow keys move between the options matching `optionSelector`.
 */
function useDropdown(optionSelector: string) {
  const [isOpen, setIsOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    const update = () => {
      if (anchorRef.current) setStyle(viewportPosition(anchorRef.current));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !listRef.current?.contains(target)) setIsOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [isOpen]);

  const options = () => [...(listRef.current?.querySelectorAll<HTMLElement>(optionSelector) ?? [])];
  function onFieldKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setIsOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setIsOpen(true);
      window.requestAnimationFrame(() => options()[0]?.focus());
    }
  }
  function onListKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setIsOpen(false);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = options();
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    items[event.key === 'ArrowDown' ? Math.min(items.length - 1, index + 1) : Math.max(0, index - 1)]?.focus();
  }
  function renderList(props: {
    id: string;
    role: 'group' | 'listbox';
    label: string;
    className: string;
    children: ReactNode;
  }) {
    return (
      isOpen &&
      createPortal(
        <div
          className={props.className}
          id={props.id}
          role={props.role}
          aria-label={props.label}
          ref={listRef}
          style={style}
          onKeyDown={onListKeyDown}
        >
          {props.children}
        </div>,
        document.body,
      )
    );
  }
  return { isOpen, setIsOpen, rootRef, anchorRef, onFieldKeyDown, renderList };
}

export function GroupMultiSelect({
  groups,
  selectedGroupIds,
  onChange,
  noun = 'groups',
}: {
  groups: Array<{ id: number; name: string }>;
  selectedGroupIds: number[];
  onChange: (groupIds: number[]) => void;
  noun?: string;
}) {
  const optionsId = useId();
  const [search, setSearch] = useState('');
  const { isOpen, setIsOpen, rootRef, anchorRef, onFieldKeyDown, renderList } = useDropdown('.group-option input');
  const selectedGroups = groups.filter((group) => selectedGroupIds.includes(group.id));
  const filteredGroups = groups.filter((group) => group.name.toLowerCase().includes(search.trim().toLowerCase()));
  const toggleGroup = (groupId: number) =>
    onChange(
      selectedGroupIds.includes(groupId)
        ? selectedGroupIds.filter((id) => id !== groupId)
        : [...selectedGroupIds, groupId],
    );

  return (
    <div className="group-multiselect" ref={rootRef}>
      <div className="group-selected-list" aria-label={`Selected ${noun}`}>
        {selectedGroups.length > 0 ? (
          selectedGroups.map((group) => (
            <span className="group-selected-chip" key={group.id}>
              {group.name}
              <button type="button" onClick={() => toggleGroup(group.id)} aria-label={`Remove ${group.name}`}>
                ×
              </button>
            </span>
          ))
        ) : (
          <span className="group-empty-selection">No {noun} selected</span>
        )}
      </div>
      <div className="group-search-control" ref={anchorRef}>
        <input
          className="form-control group-search-input"
          type="search"
          value={search}
          onFocus={() => setIsOpen(true)}
          onClick={() => setIsOpen(true)}
          onChange={(event) => {
            setSearch(event.target.value);
            setIsOpen(true);
          }}
          onKeyDown={onFieldKeyDown}
          placeholder={`Search and add ${noun}...`}
          aria-label={`Search ${noun}`}
          aria-expanded={isOpen}
          aria-controls={optionsId}
        />
        <button
          className="group-dropdown-toggle"
          type="button"
          onClick={() => setIsOpen((current) => !current)}
          aria-label={isOpen ? `Close ${noun} options` : `Open ${noun} options`}
          aria-expanded={isOpen}
        >
          ▾
        </button>
      </div>
      {renderList({
        id: optionsId,
        role: 'group',
        label: `Available ${noun}`,
        className: 'group-option-list',
        children: (
          <>
            {groups.length === 0 && <span>No {noun} available.</span>}
            {groups.length > 0 && filteredGroups.length === 0 && <span>No {noun} match your search.</span>}
            {filteredGroups.map((group) => (
              <label className="group-option" key={group.id}>
                <input
                  type="checkbox"
                  checked={selectedGroupIds.includes(group.id)}
                  onChange={() => toggleGroup(group.id)}
                />
                <span>{group.name}</span>
              </label>
            ))}
          </>
        ),
      })}
    </div>
  );
}

export function EmployeeCombobox({
  employees,
  selectedEmployeeId,
  search,
  onSearchChange,
  onSelect,
}: {
  employees: Employee[];
  selectedEmployeeId: string;
  search: string;
  onSearchChange: (value: string) => void;
  onSelect: (employeeId: string) => void;
}) {
  const { isOpen, setIsOpen, rootRef, anchorRef, onFieldKeyDown, renderList } =
    useDropdown('.employee-combobox-option');
  const selectedEmployee = employees.find((employee) => String(employee.id) === selectedEmployeeId);
  const filteredEmployees = employees.filter((employee) =>
    `${employee.name} ${employee.email}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const choose = (employeeId: string) => {
    onSelect(employeeId);
    onSearchChange('');
    setIsOpen(false);
  };

  return (
    <div className="employee-combobox" ref={rootRef}>
      <div className="employee-combobox-control" ref={anchorRef}>
        <input
          className="form-control"
          type="search"
          value={selectedEmployee && !isOpen ? selectedEmployee.name : search}
          onFocus={() => setIsOpen(true)}
          onClick={() => setIsOpen(true)}
          onChange={(event) => {
            onSearchChange(event.target.value);
            onSelect('');
            setIsOpen(true);
          }}
          onKeyDown={onFieldKeyDown}
          placeholder="Search employees..."
          aria-label="Search employees to add"
          aria-expanded={isOpen}
          aria-controls="group-member-options"
        />
        {selectedEmployeeId !== '' && (
          <button type="button" onClick={() => choose('')} aria-label="Clear selected employee">
            ×
          </button>
        )}
        <button
          type="button"
          onClick={() => setIsOpen((current) => !current)}
          aria-label={isOpen ? 'Close employee options' : 'Open employee options'}
          aria-expanded={isOpen}
        >
          ▾
        </button>
      </div>
      {renderList({
        id: 'group-member-options',
        role: 'listbox',
        label: 'Eligible employees',
        className: 'employee-combobox-options',
        children: (
          <>
            {employees.length === 0 && (
              <div className="employee-combobox-empty">All employees are already members of this group.</div>
            )}
            {employees.length > 0 && filteredEmployees.length === 0 && (
              <div className="employee-combobox-empty">No employees match your search.</div>
            )}
            {filteredEmployees.map((employee) => (
              <button
                className="employee-combobox-option"
                type="button"
                key={employee.id}
                role="option"
                aria-selected={String(employee.id) === selectedEmployeeId}
                onClick={() => choose(String(employee.id))}
              >
                <strong>{employee.name}</strong>
                <span>{employee.email}</span>
              </button>
            ))}
          </>
        ),
      })}
    </div>
  );
}
