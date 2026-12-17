import { useState } from 'react';
import { useApiResource } from '../../app/useApiResource';
import { Link } from 'react-router';
import AppLayout from '../layout/AppLayout';
import { useAppAuth } from '../../auth/useAppAuth';
import { ApiAccessError } from '../../auth/authenticated-api';
import { fetchEmployeeDashboard, type AssignedEvaluation, type EmployeeResults } from './employee-home.api';
import {
  dashboardWork,
  evaluationOverdue,
  evaluationStatus,
  evaluationTitle,
  historyByCampaign,
} from './employee-home.utils';
import './employee-home.css';
import InlineMessage from '../../components/feedback/InlineMessage';
import LoadingState from '../../components/feedback/LoadingState';
import { useDates } from '../../app/dates';

function getGreeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function EvaluationRow({ evaluation, upcoming = false }: { evaluation: AssignedEvaluation; upcoming?: boolean }) {
  const dates = useDates();
  const status = evaluationStatus(evaluation);
  const title = evaluationTitle(evaluation);
  return (
    <div className="employee-compact-row" data-assignment-id={evaluation.id}>
      <div>
        <strong>{title}</strong>
        <span>
          {evaluation.formName} · {evaluation.campaignName} ·{' '}
          {upcoming
            ? `Starts ${dates.day(evaluation.campaignStartDate, undefined, 'No deadline')}`
            : `Due ${dates.day(evaluation.dueDate, undefined, 'No deadline')}`}
        </span>
        <small>
          {upcoming ? (
            'Upcoming'
          ) : (
            <>
              {status}
              {evaluation.campaignStatus === 'review' ? ' · Review' : ''}
              {evaluationOverdue(evaluation) ? ' · Overdue' : ''}
            </>
          )}
        </small>
      </div>
      {!upcoming && (
        <Link
          className="btn btn-secondary employee-compact-action"
          to={`/evaluations/${evaluation.id}`}
          aria-label={`${status === 'In progress' ? 'Continue' : 'Start'} ${title.toLowerCase()} · ${evaluation.formName} · ${evaluation.campaignName}${evaluationOverdue(evaluation) ? ' · Overdue' : ''}`}
        >
          {status === 'In progress' ? 'Continue' : 'Start'}
        </Link>
      )}
    </div>
  );
}

const score = (value: number | null) => (value === null ? '–' : value.toFixed(1));

function Trend({ current, previous }: { current: number | null; previous: number | null }) {
  if (current === null || previous === null || Math.abs(current - previous) < 0.05) return null;
  const up = current > previous;
  return (
    <span className={`employee-trend ${up ? 'up' : 'down'}`} title={`Previous campaign: ${score(previous)}`}>
      {up ? '▲' : '▼'} {Math.abs(current - previous).toFixed(1)}
    </span>
  );
}

function Findings({ title, items }: { title: string; items: EmployeeResults['strengths'] }) {
  return (
    <div className="employee-findings">
      <h3>{title}</h3>
      {items.length ? (
        <ul>
          {items.map((item, index) => (
            <li key={index}>
              {item.section_name && <span>{item.section_name}</span>}
              <p>{item.text}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="employee-plain-empty">Appears once HR has reviewed your results.</p>
      )}
    </div>
  );
}

function ResultsCard({ results }: { results: EmployeeResults }) {
  return (
    <section className="card employee-dashboard-panel" aria-labelledby="employee-results-heading">
      <div className="employee-panel-heading">
        <h2 id="employee-results-heading">Your results</h2>
        <span>{results.campaign_name}</span>
      </div>
      <div className="employee-scores">
        <div className="employee-scores-legend">
          <span className="peer">Colleagues</span>
          <span className="self">Self</span>
        </div>
        {results.sections.map((section) => (
          <div className="employee-score" key={section.name}>
            <div className="employee-score-label">
              <strong>{section.name}</strong>
              {section.peer_score === null ? (
                <span className="employee-score-missing">Not enough reviews</span>
              ) : (
                <span>
                  {score(section.peer_score)}{' '}
                  <Trend current={section.peer_score} previous={section.previous_peer_score} />
                  <small>self {score(section.self_score)}</small>
                </span>
              )}
            </div>
            {section.peer_score !== null && (
              <>
                <div className="employee-score-bar peer">
                  <span style={{ width: `${((section.peer_score - 1) / 4) * 100}%` }} />
                </div>
                {section.self_score !== null && (
                  <div className="employee-score-bar self">
                    <span style={{ width: `${((section.self_score - 1) / 4) * 100}%` }} />
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <div className="employee-findings-grid">
        <Findings title="Strengths" items={results.strengths} />
        <Findings title="Development goals" items={results.development_areas} />
      </div>
      <p className="employee-goals-source">
        Scores are on a 1–5 scale; the arrow compares with your previous campaign. Texts are based on your colleagues'
        feedback and reviewed by HR. Shown until your next campaign closes.
      </p>
    </section>
  );
}

type EmployeeHomeProps = { forceEmptyState?: boolean };

export default function EmployeeHome({ forceEmptyState = false }: EmployeeHomeProps) {
  const dates = useDates();
  const { state, getAccessToken, retryAuth0 } = useAppAuth();
  const user = state.status === 'authenticated' ? state.user : null;
  const userId = user?.id;
  const [historyLimit, setHistoryLimit] = useState(5);
  const { data: dashboard, error } = useApiResource(
    forceEmptyState || userId === undefined || !getAccessToken
      ? null
      : (signal) =>
          fetchEmployeeDashboard(getAccessToken, userId, signal).catch((cause: unknown) => {
            if (cause instanceof ApiAccessError && cause.status === 401) retryAuth0();
            throw cause;
          }),
    [forceEmptyState, userId],
    'Evaluations could not be loaded.',
  );
  const evaluations = dashboard?.evaluations ?? [];
  const restrictedCampaigns = dashboard?.restrictedCampaigns ?? [];
  const currentDate = dashboard?.currentDate ?? null;
  const results = forceEmptyState ? null : (dashboard?.results ?? null);
  const loading = !forceEmptyState && user !== null && !dashboard && !error;

  const { actionable, nextDeadline, upcoming, history } = dashboardWork(forceEmptyState ? [] : evaluations);
  const campaigns = historyByCampaign(history);
  const taskSummary = actionable.length
    ? `${actionable.length} open${nextDeadline ? ` · next due ${dates.day(nextDeadline.dueDate, undefined, 'No deadline')}` : ''}`
    : 'Nothing open';

  return (
    <AppLayout activePage="employee-home" pageClassName="employee-home-page">
      <main className="main-content employee-home-main">
        <header className="employee-home-header">
          <h1>
            {getGreeting()}, {user?.employee.full_name || 'there'}
          </h1>
          {currentDate && (
            <time dateTime={currentDate}>{dates.day(currentDate, { weekday: true, month: 'long' })}</time>
          )}
        </header>

        {!forceEmptyState &&
          !loading &&
          !error &&
          restrictedCampaigns.map((item) => (
            <p className="employee-home-notice" role="status" key={item.campaignId}>
              {item.status === 'paused'
                ? `${item.campaignName} is temporarily paused. Its questionnaires and saved drafts are unavailable until the campaign resumes.`
                : `${item.campaignName} has closed. The questionnaires you didn't submit are no longer available.`}
            </p>
          ))}

        <section className="card employee-dashboard-panel" aria-labelledby="employee-tasks-heading">
          <div className="employee-panel-heading">
            <h2 id="employee-tasks-heading">Your tasks</h2>
            {!loading && !error && <span>{taskSummary}</span>}
          </div>
          {loading ? (
            <LoadingState variant="section" label="Loading evaluations" />
          ) : error ? (
            <InlineMessage tone="error">{error}</InlineMessage>
          ) : actionable.length ? (
            <div className="employee-compact-list">
              {actionable.map((item) => (
                <EvaluationRow key={item.id} evaluation={item} />
              ))}
            </div>
          ) : (
            <p className="employee-plain-empty">
              You're all caught up. New evaluations appear here when a campaign starts.
            </p>
          )}
          {!loading && !error && upcoming.length > 0 && (
            <div className="employee-upcoming">
              <h3>Upcoming</h3>
              <div className="employee-compact-list">
                {upcoming.map((item) => (
                  <EvaluationRow key={item.id} evaluation={item} upcoming />
                ))}
              </div>
            </div>
          )}
        </section>

        {results && <ResultsCard results={results} />}

        <section className="card employee-dashboard-panel" aria-labelledby="employee-history-heading">
          <div className="employee-panel-heading">
            <h2 id="employee-history-heading">History</h2>
          </div>
          {loading ? (
            <LoadingState variant="section" label="Loading history" />
          ) : error ? (
            <p className="employee-plain-empty">History could not be loaded.</p>
          ) : campaigns.length ? (
            <>
              <div className="employee-history-list">
                {campaigns.slice(0, historyLimit).map((campaign) => (
                  <details key={campaign.id}>
                    <summary>
                      <strong>{campaign.name}</strong>
                      <span>
                        {campaign.closed ? 'Closed' : 'In progress'} · {campaign.items.length}{' '}
                        {campaign.items.length === 1 ? 'evaluation' : 'evaluations'} submitted
                      </span>
                    </summary>
                    <ul>
                      {campaign.items.map((item) => (
                        <li key={item.id}>
                          {item.evaluatorId === item.evaluateeId ? 'Self-evaluation' : item.evaluateeName}
                          <span>
                            {item.formName}
                            {item.finishDate ? ` · ${dates.day(item.finishDate, undefined, '')}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
              {campaigns.length > historyLimit && (
                <button
                  type="button"
                  className="employee-history-toggle"
                  onClick={() => setHistoryLimit(historyLimit + 5)}
                >
                  Show more campaigns
                </button>
              )}
            </>
          ) : (
            <p className="employee-plain-empty">No submitted evaluations yet.</p>
          )}
        </section>
      </main>
    </AppLayout>
  );
}
