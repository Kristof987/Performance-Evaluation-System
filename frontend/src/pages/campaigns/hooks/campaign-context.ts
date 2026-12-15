import type { RefObject } from 'react';
import type { AccessTokenGetter } from '../../../auth/authenticated-api';
import type { useToast } from '../../../components/feedback/feedback-context';
import type { CampaignFeedback } from '../components/CampaignValidationPanel';
import type { Campaign, CampaignEvaluationMatrix, CampaignEvaluationRules } from '../campaign.types';
import { matrixKey } from '../matrix.utils';

// What the campaign page's hooks share. routeVersion changes when the user leaves the campaign,
// so an answer that arrives later is dropped.
export type CampaignContext = {
  id: string | undefined;
  campaign: Campaign | null;
  canManage: boolean;
  getAccessToken: AccessTokenGetter;
  routeVersion: RefObject<number>;
  onAuthError: (error: unknown) => void;
  notify: (message: string) => void;
  toast: ReturnType<typeof useToast>;
  setCampaign: (campaign: Campaign | null) => void;
  showCampaign: (campaign: Campaign) => void;
  setActionMessage: (message: string) => void;
  setConfigurationFeedback: (feedback: CampaignFeedback | null) => void;
};

export function sameIds(first: number[], second: number[]) {
  if (first.length !== second.length) return false;
  const a = [...first].sort((x, y) => x - y);
  const b = [...second].sort((x, y) => x - y);
  return a.every((id, index) => id === b[index]);
}

export function ruleKey(groupId: number, evaluatorRoleId: number, evaluateeRoleId: number) {
  return `${groupId}:${evaluatorRoleId}:${evaluateeRoleId}`;
}

export function ruleFormMap(rules: CampaignEvaluationRules) {
  const map: Record<string, number | null> = {};
  for (const group of rules.groups) {
    for (const pair of group.rolePairs) map[ruleKey(group.groupId, pair.evaluatorRoleId, pair.evaluateeRoleId)] = pair.formId;
  }
  return map;
}

export function sameRuleForms(first: Record<string, number | null>, second: Record<string, number | null>) {
  const keys = new Set([...Object.keys(first), ...Object.keys(second)]);
  return [...keys].every((key) => (first[key] ?? null) === (second[key] ?? null));
}

// An issued self-evaluation counts in every group the person belongs to.
export function matrixAssignmentMap(matrix: CampaignEvaluationMatrix) {
  const map: Record<string, boolean> = {};
  const selfIds = new Set<number>();
  for (const group of matrix.groups) {
    for (const assignment of group.assignments) {
      map[matrixKey(group.groupId, assignment.evaluatorId, assignment.evaluateeId)] = true;
      if (assignment.issued && assignment.evaluatorId === assignment.evaluateeId) selfIds.add(assignment.evaluatorId);
    }
  }
  for (const employeeId of selfIds) {
    for (const group of matrix.groups) {
      if (group.employees.some((person) => person.id === employeeId)) map[matrixKey(group.groupId, employeeId, employeeId)] = true;
    }
  }
  return map;
}
