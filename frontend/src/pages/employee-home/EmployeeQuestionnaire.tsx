import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import AppLayout from '../layout/AppLayout';
import { formatUserName } from '../layout/sidebar-user';
import { useAppAuth } from '../../auth/useAppAuth';
import { usePageTitle } from '../../app/usePageTitle';
import { ApiAccessError, ApiRequestError } from '../../auth/authenticated-api';
import type { FormQuestion } from '../forms/forms.api';
import { ChoiceRows, RatingChoices } from '../forms/QuestionnaireChoices';
import {
  fetchAssignedQuestionnaire,
  issuedQuestions,
  saveAssignedQuestionnaire,
  type AssignedQuestionnaire,
  type QuestionnaireAnswer,
} from './employee-home.api';
import { evaluationAvailable, evaluationOverdue } from './employee-home.utils';
import './employee-home.css';
import './employee-questionnaire.css';
import InlineMessage from '../../components/feedback/InlineMessage';
import { useConfirm, useToast } from '../../components/feedback/feedback-context';
import Pending from '../../components/feedback/Pending';
import LoadingState from '../../components/feedback/LoadingState';
import { errorMessage } from '../../app/errors';

type AnswerValue = QuestionnaireAnswer['value'];
type SaveState = 'idle' | 'saved' | 'failed';

function optionsFor(question: FormQuestion) {
  return (question.options ?? []).map((option) => ({ value: option.id, label: option.label }));
}

function isScale(question: FormQuestion) {
  return question.type === 'Scale';
}
function scaleLimits(question: FormQuestion) {
  return { min: question.scale_min ?? 1, max: question.scale_max ?? 5 };
}

function isQuestionAnswered(question: FormQuestion, value: AnswerValue | undefined) {
  if (isScale(question)) {
    const { min, max } = scaleLimits(question);
    return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
  }
  if (question.type === 'Single choice') {
    return typeof value === 'string' && optionsFor(question).some((option) => option.value === value);
  }
  if (question.type === 'Multiple choice') {
    const options = new Set(optionsFor(question).map((option) => option.value));
    return (
      Array.isArray(value) &&
      value.length > 0 &&
      value.length === new Set(value).size &&
      value.every((item) => typeof item === 'string' && options.has(item))
    );
  }
  if (question.type === 'Number') {
    return typeof value === 'number' && Number.isFinite(value);
  }
  if (question.type === 'Date') {
    return typeof value === 'string' && value.trim() !== '';
  }
  return typeof value === 'string' && value.trim() !== '';
}

function QuestionControl({
  question,
  value,
  readOnly,
  onChange,
}: {
  question: FormQuestion;
  value: AnswerValue | undefined;
  readOnly: boolean;
  onChange: (value: AnswerValue | null) => void;
}) {
  const inputId = `employee-question-${question.id}`;
  if (isScale(question)) {
    const { min, max } = scaleLimits(question);
    return (
      <RatingChoices
        name={question.id}
        min={min}
        max={max}
        minLabel={question.min_label}
        maxLabel={question.max_label}
        labels={Array.isArray(question.scale_labels) ? (question.scale_labels as string[]) : undefined}
        value={typeof value === 'number' ? value : undefined}
        readOnly={readOnly}
        onChange={(rating) => onChange(rating)}
      />
    );
  }
  if (question.type === 'Single choice' || question.type === 'Multiple choice') {
    const options = optionsFor(question);
    if (options.length === 0) return <div className="employee-questionnaire-empty-control">No choices configured.</div>;
    return (
      <ChoiceRows
        name={question.id}
        options={options}
        multiple={question.type === 'Multiple choice'}
        value={typeof value === 'string' || Array.isArray(value) ? value : undefined}
        readOnly={readOnly}
        onChange={(next) => onChange(next)}
      />
    );
  }
  if (question.type === 'File upload') {
    return <p className="employee-questionnaire-empty-control">File upload answers are not supported yet.</p>;
  }
  if (question.type === 'Number' || question.type === 'Date') {
    return (
      <input
        id={inputId}
        className="form-control employee-questionnaire-control"
        aria-label={question.text}
        type={question.type === 'Number' ? 'number' : 'date'}
        value={typeof value === 'number' || typeof value === 'string' ? value : ''}
        disabled={readOnly}
        onChange={(event) =>
          onChange(
            event.target.value === ''
              ? null
              : question.type === 'Number'
                ? Number(event.target.value)
                : event.target.value,
          )
        }
      />
    );
  }
  return (
    <textarea
      id={inputId}
      className="form-control employee-questionnaire-control questionnaire-textarea"
      aria-label={question.text}
      value={typeof value === 'string' ? value : ''}
      disabled={readOnly}
      placeholder="Type your response..."
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function QuestionItem({
  question,
  index,
  value,
  readOnly,
  submitAttempted,
  onChange,
}: {
  question: FormQuestion;
  index: number;
  value: AnswerValue | undefined;
  readOnly: boolean;
  submitAttempted: boolean;
  onChange: (value: AnswerValue | null) => void;
}) {
  const hasError = submitAttempted && question.required && !isQuestionAnswered(question, value);
  return (
    <div
      className={
        hasError
          ? 'questionnaire-question employee-questionnaire-question has-error'
          : 'questionnaire-question employee-questionnaire-question'
      }
    >
      <div className="questionnaire-question-title">
        <span>{index}.</span>
        <label htmlFor={`employee-question-${question.id}`}>
          {question.text || 'Untitled question'} {question.required && <span aria-label="required">*</span>}
        </label>
      </div>
      {(question.helpText ?? '').trim() !== '' && <p className="employee-questionnaire-help">{question.helpText}</p>}
      <QuestionControl question={question} value={value} readOnly={readOnly} onChange={onChange} />
      {hasError && (
        <p className="employee-questionnaire-error" role="alert">
          This question is required.
        </p>
      )}
    </div>
  );
}

// Every questionnaire (and every signed-in user) gets a fresh page, so no answers carry over.
export default function EmployeeQuestionnaire() {
  const { id } = useParams();
  const { state } = useAppAuth();
  const userId = state.status === 'authenticated' ? state.user.id : undefined;
  return <QuestionnairePage key={`${userId}:${id}`} />;
}

function QuestionnairePage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { state, getAccessToken, retryAuth0 } = useAppAuth();
  const aiEnabled = state.status === 'authenticated' && state.user.ai_enabled === true;
  const userId = state.status === 'authenticated' ? state.user.id : undefined;
  const canSubmit = state.status === 'authenticated' && state.user.permissions.includes('evaluations.submit');
  const evaluationId = Number(id);
  const [questionnaire, setQuestionnaire] = useState<AssignedQuestionnaire | null>(null);
  const [answers, setAnswers] = useState<QuestionnaireAnswer[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const requestVersion = useRef(0);
  const visibleQuestionnaire =
    questionnaire?.evaluation.id === evaluationId && evaluationAvailable(questionnaire.evaluation)
      ? questionnaire
      : null;
  usePageTitle(
    visibleQuestionnaire ? `Evaluating ${formatUserName(visibleQuestionnaire.evaluation.evaluateeName)}` : 'Evaluation',
  );
  const questions = visibleQuestionnaire ? issuedQuestions(visibleQuestionnaire.blocks) : [];
  const fromHr = searchParams.get('from') === 'hr';
  const backPath = fromHr ? '/my-evaluations' : '/employee-home';

  useEffect(() => {
    const version = ++requestVersion.current;
    if (userId === undefined || !getAccessToken || !Number.isSafeInteger(evaluationId) || evaluationId <= 0) return;
    const controller = new AbortController();
    fetchAssignedQuestionnaire(getAccessToken, userId, evaluationId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted && requestVersion.current === version) {
          setQuestionnaire(result);
          setAnswers(evaluationAvailable(result.evaluation) ? result.answers : []);
        }
      })
      .catch((cause: unknown) => {
        if (cause instanceof ApiAccessError && cause.status === 401) retryAuth0();
        if (!controller.signal.aborted && requestVersion.current === version)
          setError(errorMessage(cause, 'Questionnaire could not be loaded.'));
      });
    return () => {
      controller.abort();
      requestVersion.current++;
    };
  }, [userId, evaluationId, getAccessToken]);

  // Answers live only in this page until saved: warn before a reload or tab close drops them.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function leave(event: MouseEvent<HTMLAnchorElement>) {
    if (!dirty || saving) return;
    event.preventDefault();
    if (
      await confirm({
        title: 'Leave without saving?',
        message: 'Your unsaved answers will be lost. Save a draft first if you want to continue later.',
        confirmLabel: 'Discard answers',
        tone: 'danger',
      })
    )
      navigate(backPath);
  }

  async function requestSubmit() {
    if (saving || readOnly) return;
    setSubmitAttempted(true);
    if (
      !questions.length ||
      questions.some(
        (question) =>
          question.required &&
          !isQuestionAnswered(question, answers.find((answer) => answer.question_id === question.id)?.value),
      )
    ) {
      setError('Answer all required questions before submitting.');
      return;
    }
    setError('');
    const evaluatee = visibleQuestionnaire
      ? formatUserName(visibleQuestionnaire.evaluation.evaluateeName)
      : 'this person';
    if (
      await confirm({
        title: 'Submit evaluation?',
        message: `Once submitted, your answers about ${evaluatee} can’t be edited.`,
        confirmLabel: 'Submit evaluation',
      })
    )
      void save(true);
  }

  function updateAnswer(questionId: string, value: AnswerValue | null) {
    setAnswers((current) => [
      ...current.filter((answer) => answer.question_id !== questionId),
      ...(value === null || value === '' || (Array.isArray(value) && value.length === 0)
        ? []
        : [{ question_id: questionId, value }]),
    ]);
    setDirty(true);
    setSaveState('idle');
    setError('');
  }

  async function save(submit: boolean) {
    if (!visibleQuestionnaire || userId === undefined || !getAccessToken || !canSubmit || saving || readOnly) return;
    const version = requestVersion.current;
    setSubmitAttempted(submit);
    if (
      submit &&
      (!questions.length ||
        questions.some(
          (question) =>
            question.required &&
            !isQuestionAnswered(question, answers.find((answer) => answer.question_id === question.id)?.value),
        ))
    ) {
      setError('Answer all required questions before submitting.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = await saveAssignedQuestionnaire(getAccessToken, userId, evaluationId, answers, submit);
      if (requestVersion.current !== version) return;
      setQuestionnaire(saved);
      setAnswers(evaluationAvailable(saved.evaluation) ? saved.answers : []);
      setDirty(false);
      setSaveState('saved');
      if (submit) {
        toast.success(`Evaluation of ${formatUserName(visibleQuestionnaire.evaluation.evaluateeName)} submitted`);
        navigate(backPath);
      } else toast.success('Draft saved');
    } catch (cause) {
      if (requestVersion.current !== version) return;
      if (cause instanceof ApiAccessError && cause.status === 401) retryAuth0();
      if (
        (cause instanceof ApiRequestError && cause.status === 404) ||
        (cause instanceof ApiAccessError && cause.status === 403)
      ) {
        setQuestionnaire(null);
        setAnswers([]);
        setDirty(false);
      }
      setSaveState('failed');
      setError(errorMessage(cause, 'Questionnaire could not be saved.'));
    } finally {
      if (requestVersion.current === version) setSaving(false);
    }
  }

  const readOnly = !canSubmit || visibleQuestionnaire?.evaluation.finishDate !== null || !visibleQuestionnaire;
  const answeredCount = questions.filter((question) =>
    isQuestionAnswered(question, answers.find((answer) => answer.question_id === question.id)?.value),
  ).length;
  const questionCount = questions.length;
  const progress = questionCount === 0 ? 0 : Math.round((answeredCount / questionCount) * 100);
  const saveLabel = saving ? (
    <Pending label="Saving" />
  ) : dirty ? (
    'Unsaved changes'
  ) : saveState === 'saved' ? (
    'All changes saved'
  ) : saveState === 'failed' ? (
    'Save failed'
  ) : (
    'No unsaved changes'
  );

  return (
    <AppLayout activePage={fromHr ? 'my-evaluations' : 'employee-home'} pageClassName="employee-home-page">
      <main className="main-content employee-home-main employee-questionnaire-page">
        <div className="employee-questionnaire-shell">
          <Link
            className="campaign-details-link"
            to={backPath}
            onClick={(event) => {
              void leave(event);
            }}
          >
            ← Back to your tasks
          </Link>
          {!visibleQuestionnaire ? (
            error ? (
              <InlineMessage tone="error">{error}</InlineMessage>
            ) : questionnaire?.evaluation.id === evaluationId ? (
              <p className="card card-padded employee-questionnaire-state">
                This questionnaire is not currently available.
              </p>
            ) : userId === undefined || !Number.isSafeInteger(evaluationId) || evaluationId <= 0 ? (
              <p className="card card-padded employee-questionnaire-state">Questionnaire not found.</p>
            ) : (
              <LoadingState variant="page" label="Loading questionnaire" />
            )
          ) : (
            <>
              <header className="employee-questionnaire-header">
                <p className="employee-questionnaire-context">
                  {visibleQuestionnaire.evaluation.campaignName} ·{' '}
                  {visibleQuestionnaire.evaluation.evaluatorId === visibleQuestionnaire.evaluation.evaluateeId
                    ? 'Self-evaluation'
                    : 'Evaluation'}
                </p>
                <h1>{visibleQuestionnaire.evaluation.formName}</h1>
                <p>Evaluating {formatUserName(visibleQuestionnaire.evaluation.evaluateeName)}</p>
                {visibleQuestionnaire.evaluation.formDescription && (
                  <p>{visibleQuestionnaire.evaluation.formDescription}</p>
                )}
              </header>
              {aiEnabled && (
                <p className="employee-questionnaire-ai-notice" role="note">
                  Results of this campaign may be summarized with AI assistance. The AI receives only aggregated scores,
                  never names or written peer comments; every summary is reviewed by an authorized person and is not
                  used on its own for employment decisions.
                </p>
              )}
              {visibleQuestionnaire.evaluation.finishDate !== null && (
                <InlineMessage tone="info" className="employee-questionnaire-inline">
                  This questionnaire has already been submitted.
                </InlineMessage>
              )}
              {visibleQuestionnaire.evaluation.campaignStatus === 'review' &&
                visibleQuestionnaire.evaluation.finishDate === null && (
                  <InlineMessage tone="info" className="employee-questionnaire-inline">
                    This campaign is in review, so filling has ended.
                  </InlineMessage>
                )}
              {visibleQuestionnaire.evaluation.campaignStatus === 'active' &&
                evaluationOverdue(visibleQuestionnaire.evaluation) && (
                  <InlineMessage tone="warning" className="employee-questionnaire-inline">
                    The deadline has passed, so this evaluation can no longer be saved or submitted.
                  </InlineMessage>
                )}
              <section className="card employee-questionnaire-progress" aria-label="Questionnaire completion progress">
                <div>
                  <strong>
                    {answeredCount} of {questionCount} questions answered
                  </strong>
                  <span>{progress}% complete</span>
                </div>
                <div
                  className="employee-questionnaire-progress-bar"
                  role="progressbar"
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Questionnaire completion"
                >
                  <span style={{ width: `${progress}%` }} />
                </div>
              </section>
              <section className="card employee-questionnaire-panel" aria-label="Questionnaire questions">
                {questions.length === 0 ? (
                  <div className="employee-questionnaire-empty">This questionnaire has no questions yet.</div>
                ) : (
                  visibleQuestionnaire.blocks.map((block, blockIndex) => {
                    const offset = issuedQuestions(visibleQuestionnaire.blocks.slice(0, blockIndex)).length;
                    if (block.type === 'section')
                      return (
                        <div className="employee-questionnaire-section" key={`section-${block.section_id}`}>
                          <h2 className="questionnaire-section-heading">
                            {block.section?.name ?? `Section ${block.section_id}`}
                          </h2>
                          {block.questions.map((question, index) => (
                            <QuestionItem
                              key={question.id}
                              question={question}
                              index={offset + index + 1}
                              value={answers.find((answer) => answer.question_id === question.id)?.value}
                              readOnly={readOnly}
                              submitAttempted={submitAttempted}
                              onChange={(value) => updateAnswer(question.id, value)}
                            />
                          ))}
                        </div>
                      );
                    const question = block.question;
                    return (
                      <QuestionItem
                        key={question.id}
                        question={question}
                        index={offset + 1}
                        value={answers.find((answer) => answer.question_id === question.id)?.value}
                        readOnly={readOnly}
                        submitAttempted={submitAttempted}
                        onChange={(value) => updateAnswer(question.id, value)}
                      />
                    );
                  })
                )}
              </section>
              {error && (
                <InlineMessage tone="error" className="employee-questionnaire-inline">
                  {error}
                </InlineMessage>
              )}
              {!readOnly && (
                <div className="card employee-questionnaire-actions">
                  <span className={saveState === 'failed' ? 'failed' : ''} role="status">
                    {saveLabel}
                  </span>
                  <div>
                    <button
                      className="btn btn-secondary"
                      type="button"
                      disabled={saving || !dirty}
                      onClick={() => save(false)}
                    >
                      {saving ? <Pending label="Saving" /> : 'Save draft'}
                    </button>
                    <button
                      className="btn btn-primary"
                      type="button"
                      disabled={
                        saving ||
                        !questions.length ||
                        questions.some((question) => question.required && question.type === 'File upload')
                      }
                      onClick={requestSubmit}
                    >
                      Submit evaluation
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </AppLayout>
  );
}
