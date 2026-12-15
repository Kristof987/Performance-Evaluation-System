import { useAppAuth } from './AppAuth';

export function useDemoAccount(): boolean {
  const { state } = useAppAuth();
  return state.status === 'authenticated' && state.user.demo_account === true;
}
