import { useState } from 'react';
import { useApiResource } from '../../../app/useApiResource';
import { useAppAuth } from '../../../auth/useAppAuth';
import { useDates } from '../../../app/dates';
import { fetchAuditLog, type AuditCategory } from '../workspace.api';
import LoadError from '../../../components/feedback/LoadError';
import LoadingState from '../../../components/feedback/LoadingState';
import { errorMessage } from '../../../app/errors';

const PAGE_SIZE = 50;

const CATEGORIES: { value: AuditCategory; label: string }[] = [
  { value: 'lifecycle', label: 'Campaign status' },
  { value: 'operation', label: 'Campaign operations' },
  { value: 'archive', label: 'Archiving' },
  { value: 'accounts', label: 'Sign-in invitations' },
  { value: 'notifications', label: 'Email reminders' },
  { value: 'permissions', label: 'Permissions' },
  { value: 'privacy', label: 'Privacy settings' },
  { value: 'ai', label: 'AI settings' },
];

const labelFor = (category: AuditCategory) => CATEGORIES.find((item) => item.value === category)?.label ?? category;

export default function AuditLogSettings() {
  const { getAccessToken } = useAppAuth();
  const dates = useDates();
  const [category, setCategory] = useState<AuditCategory | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const {
    data,
    error: loadError,
    reload,
    setData,
  } = useApiResource(
    (signal) => fetchAuditLog(getAccessToken, { category, offset: 0, limit: PAGE_SIZE, signal }),
    [category],
    'The audit log could not load.',
  );
  const entries = data?.entries ?? [];
  const error = loadError || moreError;
  const loading = loadingMore || (!data && !loadError);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const result = await fetchAuditLog(getAccessToken, { category, offset: entries.length, limit: PAGE_SIZE });
      setData({ entries: [...entries, ...result.entries], has_more: result.has_more });
    } catch (cause) {
      setMoreError(errorMessage(cause, 'More entries could not load.'));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="card settings-panel" aria-labelledby="audit-title">
      <div className="settings-panel-header">
        <h2 id="audit-title">Audit log</h2>
        <p>Campaign status changes, issued questionnaires and changes to workspace settings, newest first.</p>
      </div>
      <label className="settings-preference-label" htmlFor="audit-category">
        Show
        <select
          id="audit-category"
          className="form-control"
          value={category ?? ''}
          onChange={(event) => {
            setMoreError('');
            setCategory((event.target.value || null) as AuditCategory | null);
          }}
        >
          <option value="">All events</option>
          {CATEGORIES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <LoadError
          message={error}
          onRetry={() => {
            setMoreError('');
            reload();
          }}
        />
      )}
      {!error && entries.length === 0 && !loading && <p className="settings-note">No events recorded yet.</p>}
      {entries.length > 0 && (
        <ol className="settings-audit-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <div className="settings-audit-meta">
                <span className={`settings-badge audit-${entry.category}`}>{labelFor(entry.category)}</span>
                <time dateTime={entry.occurred_at}>{dates.dateTime(entry.occurred_at, 'Not available')}</time>
              </div>
              <p>{entry.summary}</p>
              <small>
                {entry.campaign_name && <>{entry.campaign_name} · </>}
                {entry.is_automatic
                  ? 'Automatic'
                  : (entry.actor_name ?? (entry.actor_user_id ? `User #${entry.actor_user_id}` : 'Unknown user'))}
              </small>
            </li>
          ))}
        </ol>
      )}
      {loading && <LoadingState variant="section" label="Loading audit log" />}
      {data?.has_more && !loading && (
        <button className="btn btn-secondary settings-load-more" type="button" onClick={() => void loadMore()}>
          Load older entries
        </button>
      )}
    </section>
  );
}
