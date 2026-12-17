import type {
  Campaign,
  CampaignEvaluationMatrix,
  CampaignEvaluationMatrixResponse,
  CampaignEvaluationMatrixUpdateResponse,
  CampaignEvaluationRules,
  CampaignEvaluationRulesResponse,
  CampaignFormValues,
  CampaignGroups,
  CampaignGroupsResponse,
  CampaignOperationalMetrics,
  CampaignDeletionEligibility,
  CampaignResponse,
  CampaignSelfEvaluations,
  CampaignSelfEvaluationsResponse,
} from './campaign.types';
import { budapestInstant, budapestLocal, mapCampaignFromResponse } from './campaign.utils';

import { apiRequest, type AccessTokenGetter } from '../../auth/authenticated-api';

const requestCampaigns = <T>(
  getAccessToken: AccessTokenGetter,
  path: string,
  init: RequestInit & { json?: unknown },
  fallback: string,
) => apiRequest<T>(getAccessToken, `/campaigns${path}`, { ...init, fallback });
const campaignPath = (id: string, suffix = '') => `/${encodeURIComponent(id)}${suffix}`;

function mapSelfEvaluations(response: CampaignSelfEvaluationsResponse): CampaignSelfEvaluations {
  return {
    forms: response.forms,
    participants: response.participants.map((person) => ({
      employeeId: person.employee_id,
      name: person.employee_name,
      roleName: person.role_name,
      groupNames: person.group_names,
      formId: person.form_id,
      locked: person.locked,
    })),
  };
}

export async function fetchCampaignSelfEvaluations(getAccessToken: AccessTokenGetter, id: string, signal: AbortSignal) {
  return mapSelfEvaluations(
    await requestCampaigns<CampaignSelfEvaluationsResponse>(
      getAccessToken,
      campaignPath(id, '/self-evaluations'),
      { signal },
      'Self-evaluations could not be loaded.',
    ),
  );
}

export async function updateCampaignSelfEvaluations(
  getAccessToken: AccessTokenGetter,
  id: string,
  assignments: Array<{ employeeId: number; formId: number | null }>,
) {
  return mapSelfEvaluations(
    await requestCampaigns<CampaignSelfEvaluationsResponse>(
      getAccessToken,
      campaignPath(id, '/self-evaluations'),
      {
        method: 'PUT',
        json: { assignments: assignments.map((item) => ({ employee_id: item.employeeId, form_id: item.formId })) },
      },
      'Self-evaluations could not be saved.',
    ),
  );
}

function mapCampaignGroups(response: CampaignGroupsResponse): CampaignGroups {
  return {
    availableGroups: response.available_groups,
    assignedGroupIds: response.assigned_group_ids,
  };
}

function mapCampaignEvaluationRules(response: CampaignEvaluationRulesResponse): CampaignEvaluationRules {
  return {
    forms: response.forms,
    groups: response.groups.map((group) => ({
      groupId: group.group_id,
      groupName: group.group_name,
      rolePairs: group.role_pairs.map((rule) => ({
        evaluatorRoleId: rule.evaluator_role_id,
        evaluatorRoleName: rule.evaluator_role_name,
        evaluateeRoleId: rule.evaluatee_role_id,
        evaluateeRoleName: rule.evaluatee_role_name,
        formId: rule.form_id,
        ruleId: rule.rule_id,
        locked: rule.locked ?? false,
        required: rule.required,
      })),
    })),
  };
}

function mapCampaignEvaluationMatrix(response: CampaignEvaluationMatrixResponse): CampaignEvaluationMatrix {
  return {
    issuanceErrors: response.issuance_errors ?? [],
    groups: response.groups.map((group) => ({
      groupId: group.group_id,
      groupName: group.group_name,
      employees: group.employees.map((employee) => ({
        id: employee.id,
        name: employee.name,
        roleId: employee.role_id,
        roleName: employee.role_name,
        active: employee.active ?? true,
      })),
      assignments: group.assignments.map((assignment) => ({
        evaluatorId: assignment.evaluator_id,
        evaluateeId: assignment.evaluatee_id,
        formId: assignment.form_id,
        filledFormId: assignment.filled_form_id,
        issued: assignment.issued,
      })),
    })),
  };
}

function getPayload(form: CampaignFormValues, campaign?: Campaign) {
  return {
    name: form.name,
    description: form.description || null,
    start_date:
      campaign && form.startLocal === budapestLocal(campaign.startAt)
        ? campaign.startAt
        : budapestInstant(form.startLocal),
    end_date:
      campaign && form.endLocal === (campaign.endAt ? budapestLocal(campaign.endAt) : '')
        ? campaign.endAt
        : form.endLocal
          ? budapestInstant(form.endLocal)
          : null,
    comment: form.comment || null,
  };
}

const requestCampaign = async (
  getAccessToken: AccessTokenGetter,
  path: string,
  init: RequestInit & { json?: unknown },
  fallback: string,
) => mapCampaignFromResponse(await requestCampaigns<CampaignResponse>(getAccessToken, path, init, fallback));

export const changeCampaignSchedule = (
  getAccessToken: AccessTokenGetter,
  id: string,
  action: 'schedule' | 'unschedule',
) =>
  requestCampaign(
    getAccessToken,
    campaignPath(id, `/${action}`),
    { method: 'POST' },
    `Campaign could not be ${action === 'schedule' ? 'scheduled' : 'returned to draft'}.`,
  );

export type CampaignLifecycleAction = 'pause' | 'resume' | 'review' | 'close';

export const changeCampaignLifecycle = (
  getAccessToken: AccessTokenGetter,
  id: string,
  action: CampaignLifecycleAction,
) =>
  requestCampaign(
    getAccessToken,
    campaignPath(id, `/${action}`),
    { method: 'POST' },
    'Campaign status could not be updated.',
  );

export const fetchCampaignOperationalMetrics = (getAccessToken: AccessTokenGetter, id: string) =>
  requestCampaigns<CampaignOperationalMetrics>(
    getAccessToken,
    campaignPath(id, '/operational-metrics'),
    {},
    'Campaign completion metrics could not be loaded.',
  );

export const fetchCampaignDeletionEligibility = (getAccessToken: AccessTokenGetter, id: string) =>
  requestCampaigns<CampaignDeletionEligibility>(
    getAccessToken,
    campaignPath(id, '/deletion-eligibility'),
    {},
    'Campaign deletion eligibility could not be loaded.',
  );

export const changeCampaignArchive = (getAccessToken: AccessTokenGetter, id: string, action: 'archive' | 'unarchive') =>
  requestCampaign(
    getAccessToken,
    campaignPath(id, `/${action}`),
    { method: 'POST' },
    `Campaign could not be ${action === 'archive' ? 'archived' : 'unarchived'}.`,
  );

export async function deleteCampaign(getAccessToken: AccessTokenGetter, id: string): Promise<void> {
  await requestCampaigns(getAccessToken, campaignPath(id), { method: 'DELETE' }, 'Campaign could not be deleted.');
}

export async function fetchCampaigns(getAccessToken: AccessTokenGetter, signal: AbortSignal): Promise<Campaign[]> {
  return (
    await requestCampaigns<CampaignResponse[]>(getAccessToken, '', { signal }, 'Campaigns could not be loaded.')
  ).map(mapCampaignFromResponse);
}

export const fetchCampaign = (getAccessToken: AccessTokenGetter, id: string, signal: AbortSignal) =>
  requestCampaign(getAccessToken, campaignPath(id), { signal }, 'Campaign could not be loaded.');

export const createCampaign = (getAccessToken: AccessTokenGetter, form: CampaignFormValues) =>
  requestCampaign(getAccessToken, '', { method: 'POST', json: getPayload(form) }, 'Campaign could not be saved.');

export const updateCampaign = (getAccessToken: AccessTokenGetter, campaign: Campaign, form: CampaignFormValues) =>
  requestCampaign(
    getAccessToken,
    campaignPath(campaign.id),
    { method: 'PUT', json: getPayload(form, campaign) },
    'Campaign could not be updated.',
  );

export async function fetchCampaignGroups(
  getAccessToken: AccessTokenGetter,
  id: string,
  signal: AbortSignal,
): Promise<CampaignGroups> {
  return mapCampaignGroups(
    await requestCampaigns<CampaignGroupsResponse>(
      getAccessToken,
      campaignPath(id, '/groups'),
      { signal },
      'Campaign groups could not be loaded.',
    ),
  );
}

export async function updateCampaignGroups(
  getAccessToken: AccessTokenGetter,
  id: string,
  groupIds: number[],
): Promise<CampaignGroups> {
  return mapCampaignGroups(
    await requestCampaigns<CampaignGroupsResponse>(
      getAccessToken,
      campaignPath(id, '/groups'),
      { method: 'PUT', json: { group_ids: groupIds } },
      'Campaign groups could not be updated.',
    ),
  );
}

export async function fetchCampaignEvaluationRules(
  getAccessToken: AccessTokenGetter,
  id: string,
  signal: AbortSignal,
): Promise<CampaignEvaluationRules> {
  return mapCampaignEvaluationRules(
    await requestCampaigns<CampaignEvaluationRulesResponse>(
      getAccessToken,
      campaignPath(id, '/evaluation-rules'),
      { signal },
      'Campaign form rules could not be loaded.',
    ),
  );
}

export async function updateCampaignEvaluationRules(
  getAccessToken: AccessTokenGetter,
  id: string,
  rules: Array<{ companyGroupId: number; evaluatorRoleId: number; evaluateeRoleId: number; formId: number }>,
): Promise<CampaignEvaluationRules> {
  const json = {
    rules: rules.map((rule) => ({
      company_group_id: rule.companyGroupId,
      evaluator_role_id: rule.evaluatorRoleId,
      evaluatee_role_id: rule.evaluateeRoleId,
      form_id: rule.formId,
    })),
  };
  return mapCampaignEvaluationRules(
    await requestCampaigns<CampaignEvaluationRulesResponse>(
      getAccessToken,
      campaignPath(id, '/evaluation-rules'),
      { method: 'PUT', json },
      'Campaign form rules could not be updated.',
    ),
  );
}

export async function fetchCampaignEvaluationMatrix(
  getAccessToken: AccessTokenGetter,
  id: string,
  signal: AbortSignal,
): Promise<CampaignEvaluationMatrix> {
  return mapCampaignEvaluationMatrix(
    await requestCampaigns<CampaignEvaluationMatrixResponse>(
      getAccessToken,
      campaignPath(id, '/evaluation-matrix'),
      { signal },
      'Campaign evaluation matrix could not be loaded.',
    ),
  );
}

export async function issueCampaignPlannedEvaluations(
  getAccessToken: AccessTokenGetter,
  id: string,
): Promise<CampaignEvaluationMatrix> {
  return mapCampaignEvaluationMatrix(
    await requestCampaigns<CampaignEvaluationMatrixResponse>(
      getAccessToken,
      campaignPath(id, '/issue-planned'),
      { method: 'POST' },
      'Planned evaluations could not be issued.',
    ),
  );
}

export async function fetchCampaignSetupPreview(
  getAccessToken: AccessTokenGetter,
  id: string,
  groupIds: number[],
  signal: AbortSignal,
) {
  const query = new URLSearchParams();
  groupIds.forEach((groupId) => query.append('group_ids', String(groupId)));
  const response = await requestCampaigns<{
    rules: CampaignEvaluationRulesResponse;
    self_evaluations: CampaignSelfEvaluationsResponse;
    matrix: CampaignEvaluationMatrixResponse;
  }>(
    getAccessToken,
    campaignPath(id, `/setup-preview?${query}`),
    { signal },
    'Selected group setup could not be loaded.',
  );
  return {
    rules: mapCampaignEvaluationRules(response.rules),
    selfEvaluations: mapSelfEvaluations(response.self_evaluations),
    matrix: mapCampaignEvaluationMatrix(response.matrix),
  };
}

export async function updateCampaignEvaluationMatrix(
  getAccessToken: AccessTokenGetter,
  id: string,
  assignments: Array<{ companyGroupId: number; evaluatorId: number; evaluateeId: number }>,
): Promise<CampaignEvaluationMatrix & { createdCount: number; removedCount: number; keptCompletedCount: number }> {
  const json = {
    assignments: assignments.map((assignment) => ({
      company_group_id: assignment.companyGroupId,
      evaluator_id: assignment.evaluatorId,
      evaluatee_id: assignment.evaluateeId,
    })),
  };
  const response = await requestCampaigns<CampaignEvaluationMatrixUpdateResponse>(
    getAccessToken,
    campaignPath(id, '/evaluation-matrix'),
    { method: 'PUT', json },
    'Campaign evaluation matrix could not be updated.',
  );
  return {
    ...mapCampaignEvaluationMatrix(response),
    createdCount: response.created_count,
    removedCount: response.removed_count,
    keptCompletedCount: response.kept_completed_count,
  };
}
