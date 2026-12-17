import { createContext, useContext } from 'react';
import type { AuthMe } from '../pages/login/auth-me';
import type { AccessTokenGetter } from './authenticated-api';

export type LinkedUser = AuthMe & { employee: NonNullable<AuthMe['employee']> };

export type AppAuthState =
  | { status: 'loading'; mode: 'auth0' }
  | { status: 'unauthenticated'; mode: 'auth0' }
  | { status: 'unlinked'; mode: 'auth0' }
  | { status: 'error'; mode: 'auth0'; reason: 'forbidden' | 'network' | 'sdk' }
  | { status: 'authenticated'; mode: 'auth0'; user: LinkedUser };

export type AppAuthContextValue = {
  state: AppAuthState;
  signOut: () => void;
  retryAuth0: () => void;
  getAccessToken: AccessTokenGetter;
};

export const AppAuthContext = createContext<AppAuthContextValue | null>(null);

export function useAppAuth(): AppAuthContextValue {
  const context = useContext(AppAuthContext);
  if (!context) throw new Error('AppAuthProvider is required');
  return context;
}
