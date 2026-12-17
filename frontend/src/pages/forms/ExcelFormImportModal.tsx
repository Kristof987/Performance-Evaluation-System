import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import type { AccessTokenGetter } from '../../auth/authenticated-api';
import InlineMessage from '../../components/feedback/InlineMessage';
import Modal from '../../components/Modal';
import Pending from '../../components/feedback/Pending';
import { importFormFromExcel, type ExcelFormDraft } from './forms.api';
import { errorMessage } from '../../app/errors';

const templateUrl = new URL('../../resources/upload_form_empty_template.xlsx', import.meta.url).href;
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export default function ExcelFormImportModal({
  kind,
  getAccessToken,
  onImport,
  onClose,
}: {
  kind: 'form' | 'template';
  getAccessToken: AccessTokenGetter;
  onImport: (draft: ExcelFormDraft) => Promise<void>;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [rowErrors, setRowErrors] = useState<string[]>([]);
  const fileProblem =
    file === null
      ? ''
      : !file.name.toLowerCase().endsWith('.xlsx')
        ? 'Choose an .xlsx file.'
        : file.size > MAX_IMPORT_BYTES
          ? 'The file is larger than 2 MB.'
          : '';

  async function upload() {
    if (!file || fileProblem || pending) return;
    setPending(true);
    setError('');
    setRowErrors([]);
    try {
      const result = await importFormFromExcel(getAccessToken, file);
      if (result.errors.length || !result.form) {
        setRowErrors(result.errors);
        setError('Nothing was imported. Fix these rows and upload the file again.');
        return;
      }
      await onImport(result.form);
    } catch (cause) {
      setError(errorMessage(cause, 'The Excel file could not be imported.'));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      id="forms-excel"
      variant="forms"
      className="forms-excel-modal"
      title={`Import ${kind} from Excel`}
      busy={pending}
      onClose={onClose}
      description={`Fill in the template and upload it. The ${kind} opens in the editor to review; nothing is saved until you save it there.`}
    >
      <div className="forms-editor-modal-body forms-excel-body">
        <ol className="forms-excel-steps">
          <li>
            <a className="forms-excel-template" href={templateUrl} download="upload_form_empty_template.xlsx">
              <FileSpreadsheet size={16} aria-hidden="true" />
              Download the template
            </a>
            <small>Its Instructions sheet explains every column. Up to 200 questions, 2 MB.</small>
          </li>
          <li>
            <label className="file-picker forms-excel-picker">
              <input
                type="file"
                accept=".xlsx"
                disabled={pending}
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setError('');
                  setRowErrors([]);
                }}
              />
              <span>{file?.name ?? 'Choose the filled-in file'}</span>
            </label>
          </li>
        </ol>
        {fileProblem && <InlineMessage tone="error">{fileProblem}</InlineMessage>}
        {error && <InlineMessage tone="error">{error}</InlineMessage>}
        {rowErrors.length > 0 && (
          <ul className="forms-excel-errors">
            {rowErrors.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="forms-editor-modal-actions">
        <button className="btn btn-secondary" type="button" disabled={pending} onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn-primary" type="button" disabled={!file || !!fileProblem || pending} onClick={upload}>
          {pending ? <Pending label="Reading file" /> : 'Import'}
        </button>
      </div>
    </Modal>
  );
}
