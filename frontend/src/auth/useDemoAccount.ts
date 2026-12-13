import { useAppAuth } from './AppAuth';

/** True for the shared demo login (see backend/services/demo_account.py); the server enforces the limits. */
export function useDemoAccount(): boolean {
  const { state } = useAppAuth();
  return state.status === 'authenticated' && state.user.demo_account === true;
}
