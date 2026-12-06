import { useState } from 'react';
import { useApiResource } from '../../app/useApiResource';
import { Link } from 'react-router';
import AppLayout from '../layout/AppLayout';
import { useAppAuth } from '../../auth/AppAuth';
import { ApiAccessError } from '../../auth/authenticated-api';
import { fetchEmployeeDashboard, type AssignedEvaluation } from './employee-home.api';
import { dashboardWork, evaluationOverdue, evaluationStatus, evaluationTitle } from './employee-home.utils';
import '../hr-home/components/MetricsGrid.css';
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
        <span>{evaluation.formName} · {evaluation.campaignName} · {upcoming ? `Starts ${dates.day(evaluation.campaignStartDate, undefined, 'No deadline')}` : `Due ${dates.day(evaluation.dueDate, undefined, 'No deadline')}`}</span>
         <small>{upcoming ? 'Upcoming' : <>{status}{evaluation.campaignStatus === 'review' ? ' · Review' : ''}{evaluationOverdue(evaluation) ? ' · Overdue' : ''}</>}</small>
      </div>
      {!upcoming && (
        <Link className="btn btn-secondary employee-compact-action" to={`/evaluations/${evaluation.id}`}
           aria-label={`${status === 'In progress' ? 'Continue' : 'Start'} ${title.toLowerCase()} · ${evaluation.formName} · ${evaluation.campaignName}${evaluationOverdue(evaluation) ? ' · Overdue' : ''}`}>
          {status === 'In progress' ? 'Continue' : 'Start'}
        </Link>
      )}
    </div>
  );
}

type EmployeeHomeProps = { forceEmptyState?: boolean };

export default function EmployeeHome({ forceEmptyState = false }: EmployeeHomeProps) {
  const dates = useDates();
  const { state, getAccessToken, retryAuth0 } = useAppAuth();
  const user = state.status === 'authenticated' ? state.user : null;
  const userId = user?.id;
  const [historyLimit, setHistoryLimit] = useState(5);
  const { data: dashboard, error } = useApiResource(forceEmptyState || userId === undefined || !getAccessToken ? null : (signal) =>
    fetchEmployeeDashboard(getAccessToken, userId, signal).catch((cause: unknown) => {
      if (cause instanceof ApiAccessError && cause.status === 401) retryAuth0();
      throw cause;
    }), [forceEmptyState, userId], 'Evaluations could not be loaded.');
  const evaluations = dashboard?.evaluations ?? [];
  const restrictedCampaigns = dashboard?.restrictedCampaigns ?? [];
  const currentDate = dashboard?.currentDate ?? null;
  const goals = forceEmptyState ? null : dashboard?.developmentGoals;
  const loading = !forceEmptyState && user !== null && !dashboard && !error;

  const { actionable, completed, nextDeadline, upcoming, history } = dashboardWork(forceEmptyState ? [] : evaluations);
  const firstName = user?.employee.full_name.split(' ')[0] || 'Employee';
  const visibleHistory = history.slice(0, historyLimit);

  return (
    <AppLayout activePage="employee-home" pageClassName="employee-home-page">
      <main className="main-content employee-home-main">
        <header className="employee-home-header">
          <h1>{getGreeting()}, {firstName}</h1>
          <p>Here's what needs your attention.</p>
           {currentDate && <time dateTime={currentDate}>{dates.day(currentDate, { weekday: true, month: 'long' })}</time>}
        </header>

        {!forceEmptyState && !loading && !error && restrictedCampaigns.map((item) => (
          <p className="card card-padded employee-questionnaire-state" role="status" key={item.campaignId}>
            {item.status === 'paused'
              ? `${item.campaignName} is temporarily paused. Its questionnaires and saved drafts are unavailable until the campaign resumes.`
              : `${item.campaignName} is closed. Its questionnaires are no longer available.`}
          </p>
        ))}

         <section className="card kpi-section employee-kpi-section" aria-label="Evaluation summary for active and review campaigns">
           <div className="kpi-item"><span className="kpi-label">To complete</span><strong className="kpi-value">{loading ? '…' : actionable.length}</strong><span className="kpi-context">Active and review campaigns</span></div>
           <div className="kpi-item"><span className="kpi-label">Completed</span><strong className="kpi-value">{loading ? '…' : completed.length}</strong><span className="kpi-context">Active and review campaigns</span></div>
          <div className="kpi-item"><span className="kpi-label">Next deadline</span><strong className="kpi-value employee-deadline-value">{loading ? '…' : nextDeadline ? dates.day(nextDeadline.dueDate, undefined, 'No deadline') : 'None'}</strong><span className="kpi-context">{nextDeadline?.campaignName ?? 'No upcoming deadlines'}</span></div>
        </section>

        <div className="employee-work-overview">
          <section className="card employee-dashboard-panel employee-tasks-panel" aria-labelledby="employee-tasks-heading">
            <div className="employee-panel-heading"><h2 id="employee-tasks-heading">Your tasks</h2></div>
            {loading ? <LoadingState variant="section" label="Loading evaluations" />
              : error ? <InlineMessage tone="error">{error}</InlineMessage>
              : actionable.length ? <div className="employee-compact-list">{actionable.map((item) => <EvaluationRow key={item.id} evaluation={item} />)}</div>
              : <p className="employee-plain-empty">You're all caught up. No evaluations need your attention right now.</p>}
            {!loading && !error && upcoming.length > 0 && <div className="employee-upcoming"><h3>Upcoming</h3><div className="employee-compact-list">{upcoming.map((item) => <EvaluationRow key={item.id} evaluation={item} upcoming />)}</div></div>}
          </section>

          <section className="card employee-dashboard-panel employee-results-panel" aria-labelledby="employee-results-heading">
            <div className="employee-panel-heading"><h2 id="employee-results-heading">Your development goals</h2></div>
            {loading ? <LoadingState variant="section" label="Loading goals" />
              : goals ? <>
                <p className="employee-goals-source">From {goals.campaign_name}, based on your colleagues' feedback and reviewed by HR. They stay until your next campaign closes.</p>
                <ol className="employee-goals">{goals.goals.map((goal, index) => <li key={index}>
                  {goal.section_name && <span className="employee-goal-section">{goal.section_name}</span>}
                  <p>{goal.text}</p>
                </li>)}</ol>
              </>
              : <p className="employee-plain-empty">No development goals yet.<br />They appear here after a campaign you were evaluated in closes.</p>}
          </section>
        </div>

        <section className="card employee-dashboard-panel employee-history-panel" aria-labelledby="employee-history-heading">
          <div className="employee-panel-heading"><h2 id="employee-history-heading">History</h2></div>
          {loading ? <LoadingState variant="section" label="Loading history" />
            : error ? <p className="employee-plain-empty">History could not be loaded.</p>
            : history.length ? <>
              <div className="employee-history-list">{visibleHistory.map((item) => <div key={item.id}><strong>{evaluationTitle(item)}</strong><span>{item.formName} · {item.campaignName} · {item.finishDate ? `Completed ${dates.day(item.finishDate, undefined, 'No deadline')}` : 'Completed'}</span></div>)}</div>
              {history.length > historyLimit && <button type="button" className="employee-history-toggle" onClick={() => setHistoryLimit(historyLimit + 5)}>Show more evaluations</button>}
            </> : <p className="employee-plain-empty">No completed evaluations yet.</p>}
        </section>
      </main>
    </AppLayout>
  );
}
