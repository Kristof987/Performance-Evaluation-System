import type { useCampaignDetails } from '../../hooks/useCampaignDetails';

export type CampaignDetailsState = ReturnType<typeof useCampaignDetails>;

export type SetupSection = 'groups' | 'questionnaires' | 'pairs' | 'self';

// What the campaign's status and unsaved setup changes allow right now.
export type SetupFlags = {
  canEdit: boolean;
  canPlanPairs: boolean;
  canAssignForms: boolean;
  fillingEnded: boolean;
  setupDirty: boolean;
  setupSaveBusy: boolean;
  groupSaveBlocked: boolean;
  matrixAutoSaveBlocked: boolean;
};

export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function messageTone(message: string) {
  return /, but |state changed|status changed/i.test(message) ? 'warning' : 'error';
}

// Planned pairs that are not issued yet, and how many of them still lack a questionnaire.
export function plannedFormGaps(details: CampaignDetailsState) {
  const pairKey = (assignment: { evaluatorId: number; evaluateeId: number }) =>
    `${assignment.evaluatorId}:${assignment.evaluateeId}`;
  const unissued = details.evaluationMatrix.groups
    .flatMap((group) => group.assignments)
    .filter((assignment) => !assignment.issued);
  const isSelf = (assignment: { evaluatorId: number; evaluateeId: number }) =>
    assignment.evaluatorId === assignment.evaluateeId;
  const missingPeerPairCount = new Set(
    unissued.filter((assignment) => !isSelf(assignment) && assignment.formId == null).map(pairKey),
  ).size;
  const missingSelfPairCount = new Set(
    unissued
      .filter((assignment) => isSelf(assignment) && assignment.formId == null)
      .map((assignment) => assignment.evaluatorId),
  ).size;
  return {
    unissuedPairCount: new Set(unissued.map(pairKey)).size,
    missingPeerPairCount,
    missingSelfPairCount,
    missingPlannedForms: details.formProgress.missing > 0 || missingPeerPairCount > 0 || missingSelfPairCount > 0,
  };
}
