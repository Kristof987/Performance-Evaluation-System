import { apiRequest, type AccessTokenGetter } from '../../auth/authenticated-api';
import type { FormQuestion } from '../forms/forms.api';

type AssignedEvaluationResponse = {
  id: number;
  evaluator_id: number;
  campaign_id: number;
  campaign_name: string;
  campaign_start_date: string;
  campaign_status: 'draft' | 'scheduled' | 'active' | 'paused' | 'review' | 'closed';
  campaign_end_at: string | null;
  current_date: string;
  form_id: number;
  form_name: string;
  form_description: string | null;
  evaluatee_id: number;
  evaluatee_name: string;
  due_date: string | null;
  finish_date: string | null;
  question_count: number;
  answered_count: number;
};

type EmployeeDashboardResponse = {
  current_date: string;
  evaluations: AssignedEvaluationResponse[];
  restricted_campaigns: Array<{ campaign_id: number; campaign_name: string; campaign_status: 'paused' | 'closed' }>;
  results: EmployeeResults | null;
};

type ResultFinding = { text: string; section_name: string | null };
export type EmployeeResults = {
  campaign_name: string;
  sections: Array<{
    name: string;
    peer_score: number | null;
    self_score: number | null;
    previous_peer_score: number | null;
  }>;
  strengths: ResultFinding[];
  development_areas: ResultFinding[];
};

export type AssignedEvaluation = {
  id: number;
  evaluatorId: number;
  campaignId: number;
  campaignName: string;
  campaignStartDate: string;
  campaignStatus: AssignedEvaluationResponse['campaign_status'];
  campaignEndAt: string | null;
  currentDate: string;
  formId: number;
  formName: string;
  formDescription: string;
  evaluateeId: number;
  evaluateeName: string;
  dueDate: string | null;
  finishDate: string | null;
  questionCount: number;
  answeredCount: number;
};

export type QuestionnaireAnswer = { question_id: string; value: string | number | string[] };
export type IssuedBlock =
  | { type: 'section'; section_id: number; section?: { id: number; name: string }; questions: FormQuestion[] }
  | { type: 'question'; question: FormQuestion };
export type AssignedQuestionnaire = {
  evaluation: AssignedEvaluation;
  blocks: IssuedBlock[];
  answers: QuestionnaireAnswer[];
};
export const issuedQuestions = (blocks: IssuedBlock[]) =>
  blocks.flatMap((block) => (block.type === 'section' ? block.questions : [block.question]));

function mapIssuedBlocks(questions: Array<IssuedBlock | FormQuestion>): IssuedBlock[] {
  return questions.map((item) =>
    item.type === 'section' || item.type === 'question'
      ? (item as IssuedBlock)
      : { type: 'question' as const, question: item as FormQuestion },
  );
}

type EmployeeDashboard = {
  currentDate: string;
  evaluations: AssignedEvaluation[];
  restrictedCampaigns: Array<{ campaignId: number; campaignName: string; status: 'paused' | 'closed' }>;
  results: EmployeeResults | null;
};

function mapAssignedEvaluation(evaluation: AssignedEvaluationResponse): AssignedEvaluation {
  return {
    id: evaluation.id,
    evaluatorId: evaluation.evaluator_id,
    campaignId: evaluation.campaign_id,
    campaignName: evaluation.campaign_name,
    campaignStartDate: evaluation.campaign_start_date,
    campaignStatus: evaluation.campaign_status,
    campaignEndAt: evaluation.campaign_end_at,
    currentDate: evaluation.current_date,
    formId: evaluation.form_id,
    formName: evaluation.form_name,
    formDescription: evaluation.form_description || '',
    evaluateeId: evaluation.evaluatee_id,
    evaluateeName: evaluation.evaluatee_name,
    dueDate: evaluation.due_date,
    finishDate: evaluation.finish_date,
    questionCount: evaluation.question_count,
    answeredCount: evaluation.answered_count,
  };
}

function mapEmployeeDashboard(dashboard: EmployeeDashboardResponse): EmployeeDashboard {
  return {
    currentDate: dashboard.current_date,
    evaluations: dashboard.evaluations.map(mapAssignedEvaluation),
    restrictedCampaigns: (dashboard.restricted_campaigns ?? []).map((item) => ({
      campaignId: item.campaign_id,
      campaignName: item.campaign_name,
      status: item.campaign_status,
    })),
    results: dashboard.results ?? null,
  };
}

type QuestionnaireResponse = {
  evaluation: AssignedEvaluationResponse;
  questions: Array<IssuedBlock | FormQuestion>;
  answers: QuestionnaireAnswer[];
};
const mapQuestionnaire = (result: QuestionnaireResponse): AssignedQuestionnaire => ({
  evaluation: mapAssignedEvaluation(result.evaluation),
  blocks: mapIssuedBlocks(result.questions),
  answers: result.answers,
});

export async function fetchAssignedEvaluations(
  getAccessToken: AccessTokenGetter,
  userId: number,
  signal: AbortSignal,
): Promise<AssignedEvaluation[]> {
  const evaluations = await apiRequest<AssignedEvaluationResponse[]>(
    getAccessToken,
    `/users/${userId}/assigned-evaluations`,
    { signal, fallback: 'Assigned evaluations could not be loaded.' },
  );
  return evaluations.map(mapAssignedEvaluation);
}

export async function fetchEmployeeDashboard(
  getAccessToken: AccessTokenGetter,
  userId: number,
  signal: AbortSignal,
): Promise<EmployeeDashboard> {
  return mapEmployeeDashboard(
    await apiRequest<EmployeeDashboardResponse>(getAccessToken, `/users/${userId}/employee-dashboard`, {
      signal,
      fallback: 'Employee dashboard could not be loaded.',
    }),
  );
}

export async function fetchAssignedQuestionnaire(
  getAccessToken: AccessTokenGetter,
  userId: number,
  evaluationId: number,
  signal: AbortSignal,
): Promise<AssignedQuestionnaire> {
  return mapQuestionnaire(
    await apiRequest<QuestionnaireResponse>(getAccessToken, `/users/${userId}/assigned-evaluations/${evaluationId}`, {
      signal,
      fallback: 'Questionnaire could not be loaded.',
    }),
  );
}

export async function saveAssignedQuestionnaire(
  getAccessToken: AccessTokenGetter,
  userId: number,
  evaluationId: number,
  answers: QuestionnaireAnswer[],
  submit: boolean,
): Promise<AssignedQuestionnaire> {
  return mapQuestionnaire(
    await apiRequest<QuestionnaireResponse>(getAccessToken, `/users/${userId}/assigned-evaluations/${evaluationId}`, {
      method: 'PUT',
      json: { answers, submit },
      fallback: 'Questionnaire could not be saved.',
    }),
  );
}
