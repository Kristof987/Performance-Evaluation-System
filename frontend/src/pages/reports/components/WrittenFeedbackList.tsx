import { useApiResource } from '../../../app/useApiResource';
import { ApiAccessError, type AccessTokenGetter } from '../../../auth/authenticated-api';
import { fetchWrittenFeedback } from '../api/reports.api';
import type { WrittenFeedbackResponse } from '../types/reports.types';
import LoadError from '../../../components/feedback/LoadError';
import LoadingState from '../../../components/feedback/LoadingState';

export default function WrittenFeedbackList({
  campaignId,
  questionKey,
  sectionId,
  employeeId,
  evaluationType,
  getAccessToken,
}: {
  campaignId: number;
  questionKey: string;
  sectionId: number | null;
  employeeId?: number;
  evaluationType: 'peer' | 'self';
  getAccessToken: AccessTokenGetter;
}) {
  const {
    data: current,
    error,
    failure,
    reload,
  } = useApiResource<WrittenFeedbackResponse>(
    (signal) =>
      fetchWrittenFeedback(
        getAccessToken,
        campaignId,
        questionKey,
        evaluationType,
        { section_id: sectionId ?? undefined, employee_id: employeeId },
        signal,
      ),
    [campaignId, questionKey, sectionId, employeeId, evaluationType],
    'Written feedback could not be loaded.',
  );
  const denied = failure instanceof ApiAccessError && failure.status === 403;
  const label = evaluationType === 'peer' ? 'Peer' : 'Self-evaluation';
  return (
    <div className="reports-written-feedback" aria-label={`${label} written feedback`}>
      <strong>{label} written feedback</strong>
      {denied ? (
        <p>Written feedback is unavailable for this account.</p>
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !current ? (
        <LoadingState variant="section" label="Loading responses" />
      ) : current.availability === 'suppressed' ? (
        <p>Written feedback is unavailable for this question.</p>
      ) : current.availability === 'not_applicable' ? (
        <p>No {label.toLowerCase()} question was issued for this scope.</p>
      ) : current.availability === 'no_data' ? (
        <p>No written responses yet</p>
      ) : (
        <>
          <small>
            {current.response_count} written {current.response_count === 1 ? 'response' : 'responses'}
          </small>
          <div className="reports-written-feedback-cards">
            {current.responses.map((text, index) => (
              <p className="reports-written-feedback-card" key={index}>
                {text}
              </p>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
