import { fetchAssignedEvaluations } from '../../employee-home/employee-home.api';
import { useAppAuth } from '../../../auth/useAppAuth';
import { ApiAccessError } from '../../../auth/authenticated-api';
import { useApiResource } from '../../../app/useApiResource';

export function useMyEvaluations() {
  const { state, getAccessToken, retryAuth0 } = useAppAuth();
  const userId = state.status === 'authenticated' && state.mode === 'auth0' ? state.user.id : undefined;
  const { data, error } = useApiResource(
    userId === undefined || !getAccessToken
      ? null
      : (signal) =>
          fetchAssignedEvaluations(getAccessToken, userId, signal).catch((cause: unknown) => {
            if (cause instanceof ApiAccessError && cause.status === 401) retryAuth0();
            throw cause;
          }),
    [userId],
    'Your evaluations could not be loaded.',
  );

  return {
    evaluations: data ?? [],
    loading: userId !== undefined && !data && !error,
    error: userId === undefined ? 'Sign in to view your evaluations.' : error,
  };
}
