import { useRef, type ReactNode } from 'react';
import InlineMessage from '../../../components/feedback/InlineMessage';
import { useDialog } from '../../../components/useDialog';
import { importFileProblem } from '../import-file';
import { SIGN_IN_BADGES } from '../people-utils';
import type { Employee } from '../people.api';

export type PeopleTab = 'employees' | 'groups';

export function SignInBadge({ employee }: { employee: Employee }) {
  return <span className={`badge ${SIGN_IN_BADGES[employee.signIn]} people-status`}>{employee.signIn}</span>;
}
export type PeopleMetric = { label: string; value: ReactNode; context: ReactNode };

export function PeopleHeader({
  activeTab,
  onAddEmployee,
  onAddGroup,
  canAddEmployee,
  canAddGroup,
  onManageRoles,
}: {
  activeTab: PeopleTab;
  onAddEmployee: () => void;
  onAddGroup: () => void;
  canAddEmployee: boolean;
  canAddGroup: boolean;
  onManageRoles?: () => void;
}) {
  const employees = activeTab === 'employees';
  return (
    <section className="people-header">
      <div>
        <h1>People</h1>
        <p>Manage employees and groups in your organization.</p>
      </div>
      <div className="people-header-actions">
        {employees && onManageRoles && (
          <button className="btn btn-secondary people-button" type="button" onClick={onManageRoles}>
            Company roles
          </button>
        )}
        {(employees ? canAddEmployee : canAddGroup) && (
          <button
            className="btn btn-primary people-button"
            type="button"
            onClick={employees ? onAddEmployee : onAddGroup}
          >
            {employees ? 'Add employee' : 'Add group'}
          </button>
        )}
      </div>
    </section>
  );
}

export function PeopleTabs({ activeTab, onChange }: { activeTab: PeopleTab; onChange: (tab: PeopleTab) => void }) {
  return (
    <div className="tabs people-tabs" aria-label="People views">
      {(['employees', 'groups'] as const).map((tab) => (
        <button
          key={tab}
          className={`tab${activeTab === tab ? ' active' : ''}`}
          type="button"
          onClick={() => onChange(tab)}
        >
          {tab === 'employees' ? 'Employees' : 'Groups'}
        </button>
      ))}
    </div>
  );
}

export function PeopleMetrics({ metrics, label }: { metrics: PeopleMetric[]; label: string }) {
  return (
    <section className="card kpi-section people-kpi-section" aria-label={label}>
      {metrics.map((metric) => (
        <div className="kpi-item" key={metric.label}>
          <div className="kpi-label">{metric.label}</div>
          <div className="kpi-value">{metric.value}</div>
          <div className="kpi-context">{metric.context}</div>
        </div>
      ))}
    </section>
  );
}

export function DetailDrawer({
  isOpen,
  title,
  titleId,
  onClose,
  children,
}: {
  isOpen: boolean;
  title: string;
  titleId: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  useDialog(drawerRef, onClose, isOpen);
  if (!isOpen) return null;
  return (
    <div
      className="people-drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside className="people-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={drawerRef}>
        <div className="people-drawer-head">
          <h2 id={titleId}>{title}</h2>
          <button className="close" type="button" onClick={onClose} aria-label="Close details">
            ×
          </button>
        </div>
        <div className="people-drawer-body">{children}</div>
      </aside>
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  return message ? <span className="people-field-error">{message}</span> : null;
}

export function ImportPanel({
  title,
  description,
  file,
  message,
  errors,
  templateUrl,
  templateName,
  uploadLabel,
  uploadingLabel,
  isUploading,
  onFileChange,
  onUpload,
}: {
  title: string;
  description: string;
  file: File | null;
  message: string;
  errors: string[];
  templateUrl: string;
  templateName: string;
  uploadLabel: string;
  uploadingLabel: string;
  isUploading: boolean;
  onFileChange: (file: File | null) => void;
  onUpload: () => void;
}) {
  const fileProblem = file === null ? '' : importFileProblem(file);
  return (
    <>
      <div className="upload-box">
        <strong>{title}</strong>
        <p>{description}</p>
        <label className="file-picker">
          <input type="file" accept=".xlsx" onChange={(event) => onFileChange(event.target.files?.[0] ?? null)} />
          <span>{file?.name ?? 'Choose Excel file'}</span>
        </label>
        {fileProblem !== '' && message === '' && <InlineMessage tone="error">{fileProblem}</InlineMessage>}
      </div>
      {(message !== '' || errors.length > 0) && (
        <InlineMessage tone="error">
          {message !== '' && <p>{message}</p>}
          {errors.length > 0 && (
            <ul>
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}
        </InlineMessage>
      )}
      <div className="modal-actions">
        <a className="btn btn-secondary people-button" href={templateUrl} download={templateName}>
          Download template
        </a>
        <button
          className="btn btn-primary people-button"
          type="button"
          onClick={onUpload}
          disabled={isUploading || file === null || fileProblem !== ''}
        >
          {isUploading ? uploadingLabel : uploadLabel}
        </button>
      </div>
    </>
  );
}
