import { useState } from 'react';
import { useApiResource } from '../../app/useApiResource';
import { Link, useParams } from 'react-router';
import AppLayout from '../layout/AppLayout';
import { formatUserName } from '../layout/sidebar-user';
import { useAppAuth } from '../../auth/useAppAuth';
import { ApiAccessError } from '../../auth/authenticated-api';
import { fetchCompletionStatus, type CompletionStatusResponse } from './completionStatus.api';
import CampaignEmails from './CampaignEmails';
import InlineMessage from '../../components/feedback/InlineMessage';
import './completion-status.css';
import LoadingState from '../../components/feedback/LoadingState';
import { useDates } from '../../app/dates';

const PAGE_SIZE = 25;

function statusClass(status: string) {
  return status.toLowerCase().replace(/\s+/g, '-');
}

function SortButton({
  label,
  value,
  sort,
  order,
  onSort,
}: {
  label: string;
  value: string;
  sort: string;
  order: 'asc' | 'desc';
  onSort: (value: string) => void;
}) {
  return (
    <button className="completion-sort" type="button" onClick={() => onSort(value)}>
      {label}
      {sort === value ? (order === 'asc' ? ' ↑' : ' ↓') : ''}
    </button>
  );
}

export default function CompletionStatus() {
  const dates = useDates();
  const formatDateOrDash = (value: string | null) => dates.day(value);
  const { id } = useParams();
  const { getAccessToken, retryAuth0 } = useAppAuth();
  const campaignId = Number(id);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sort, setSort] = useState('outstanding');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const valid = Number.isSafeInteger(campaignId) && campaignId > 0;
  const { data, error } = useApiResource<CompletionStatusResponse>(
    valid && getAccessToken
      ? (signal) =>
          fetchCompletionStatus(
            getAccessToken,
            campaignId,
            { search, status, overdueOnly, sort, order, page, pageSize: PAGE_SIZE },
            signal,
          ).catch((cause: unknown) => {
            if (cause instanceof ApiAccessError) retryAuth0();
            throw cause;
          })
      : null,
    [campaignId, search, status, overdueOnly, sort, order, page],
    'Completion status could not be loaded.',
    true,
  );

  function updateSort(value: string) {
    setPage(1);
    if (sort === value) setOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSort(value);
      setOrder(value === 'evaluator' ? 'asc' : 'desc');
    }
  }

  function resetFilters() {
    setSearch('');
    setStatus('');
    setOverdueOnly(false);
    setPage(1);
  }

  const dateRange = data
    ? `${dates.day(data.campaign.start_date)} – ${data.campaign.end_date === null ? 'No end date' : dates.day(data.campaign.end_date)}`
    : '';
  const summary = data?.summary;
  const invalidRequest = !Number.isSafeInteger(campaignId) || campaignId <= 0;
  const loading = !invalidRequest && data === null && error === '';

  return (
    <AppLayout activePage="hr-home" pageClassName="completion-page">
      <main className="main-content completion-main">
        <div className="completion-back-row">
          <Link className="campaign-details-link" to={`/campaigns/${campaignId}`}>
            ← Back to campaign
          </Link>
        </div>

        <header className="completion-header">
          <h1>Completion status</h1>
          {data && (
            <p className="completion-campaign-meta">
              {data.campaign.name} · {dateRange}
            </p>
          )}
          <p>Track each evaluator’s progress. To protect anonymity, this view never shows whom they evaluate.</p>
        </header>

        {invalidRequest && <InlineMessage tone="error">Campaign not found.</InlineMessage>}
        {!invalidRequest && loading && <LoadingState variant="page" label="Loading completion status" />}
        {!invalidRequest && !loading && error && <InlineMessage tone="error">{error}</InlineMessage>}
        {!invalidRequest && !loading && !error && data && summary && (
          <>
            <section className="card completion-kpis" aria-label="Completion status metrics">
              <div className="completion-kpi completion-kpi-primary">
                <span>Completion rate</span>
                <strong>{summary.completion_rate}%</strong>
                <small>
                  {summary.completed} of {summary.total_evaluations} completed
                </small>
              </div>
              <div className="completion-kpi">
                <span>Evaluators finished</span>
                <strong>{summary.evaluators_done}</strong>
                <small>of {summary.evaluators} evaluators</small>
              </div>
              <div className="completion-kpi">
                <span>Not started</span>
                <strong>{summary.not_started}</strong>
              </div>
              <div className="completion-kpi">
                <span>In progress</span>
                <strong>{summary.in_progress}</strong>
              </div>
              <div className="completion-kpi">
                <span>Completed</span>
                <strong>{summary.completed}</strong>
              </div>
              <div className="completion-kpi">
                <span>Overdue</span>
                <strong className={summary.overdue > 0 ? 'danger' : ''}>{summary.overdue}</strong>
              </div>
            </section>

            <CampaignEmails
              campaignId={campaignId}
              isActive={data.campaign.is_active}
              hasEndDate={data.campaign.end_date !== null}
            />

            <section className="card completion-table-card">
              <div className="completion-toolbar">
                <input
                  className="form-control completion-search"
                  value={search}
                  placeholder="Search evaluator"
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
                <select
                  className="form-control"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Status filter"
                >
                  <option value="">All evaluators</option>
                  <option value="not_started">Not started</option>
                  <option value="in_progress">In progress</option>
                  <option value="completed">Finished</option>
                </select>
                <label className="completion-check">
                  <input
                    type="checkbox"
                    checked={overdueOnly}
                    onChange={(event) => {
                      setOverdueOnly(event.target.checked);
                      setPage(1);
                    }}
                  />{' '}
                  Has overdue
                </label>
                <button className="btn btn-secondary" type="button" onClick={resetFilters}>
                  Reset
                </button>
                <span className="completion-match-count">
                  {data.pagination.total_items} matching{' '}
                  {data.pagination.total_items === 1 ? 'evaluator' : 'evaluators'}
                </span>
              </div>

              <div className="completion-table">
                <div className="completion-table-header">
                  <SortButton label="Evaluator" value="evaluator" sort={sort} order={order} onSort={updateSort} />
                  <SortButton label="Progress" value="completed" sort={sort} order={order} onSort={updateSort} />
                  <div>In progress</div>
                  <div>Not started</div>
                  <SortButton label="Outstanding" value="outstanding" sort={sort} order={order} onSort={updateSort} />
                  <SortButton label="Status" value="status" sort={sort} order={order} onSort={updateSort} />
                  <SortButton
                    label="Last completed"
                    value="last_completed_at"
                    sort={sort}
                    order={order}
                    onSort={updateSort}
                  />
                </div>
                {data.rows.length === 0 ? (
                  <div className="completion-empty">
                    {summary.total_evaluations === 0
                      ? 'This campaign has no issued evaluations yet.'
                      : 'No evaluators match the current filters.'}
                  </div>
                ) : (
                  data.rows.map((row) => (
                    <div className="completion-row" key={row.evaluator_id}>
                      <div>
                        <strong>{formatUserName(row.evaluator_name)}</strong>
                        <span>{row.evaluator_email}</span>
                      </div>
                      <div className="completion-progress-cell">
                        <strong>
                          {row.completed} of {row.total}
                        </strong>
                        <span
                          className="completion-progress"
                          role="img"
                          aria-label={`${row.completed} of ${row.total} completed`}
                        >
                          <span
                            style={{ width: `${row.total > 0 ? Math.round((row.completed / row.total) * 100) : 0}%` }}
                          />
                        </span>
                      </div>
                      <div className="completion-count">{row.in_progress}</div>
                      <div className="completion-count">{row.not_started}</div>
                      <div className="completion-count">
                        <strong>{row.outstanding}</strong>
                        {row.overdue > 0 && <span className="completion-overdue">{row.overdue} overdue</span>}
                      </div>
                      <div>
                        <span className={`completion-status-pill ${statusClass(row.status_label)}`}>
                          {row.status_label === 'Completed' ? 'Finished' : row.status_label}
                        </span>
                      </div>
                      <div className="completion-date-cell">{formatDateOrDash(row.last_completed_at)}</div>
                    </div>
                  ))
                )}
              </div>

              <div className="completion-pagination">
                <span>
                  Page {data.pagination.page} of {data.pagination.total_pages}
                </span>
                <div>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={data.pagination.page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </button>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={data.pagination.page >= data.pagination.total_pages}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </AppLayout>
  );
}
