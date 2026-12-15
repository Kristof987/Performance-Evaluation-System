import { createContext, useContext } from 'react';

export type ConfirmTone = 'default' | 'danger';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
}

export type ToastTone = 'success' | 'warning' | 'error';

export interface ToastApi {
  success: (message: string) => void;
  warning: (message: string) => void;
  error: (message: string) => void;
}

export interface FeedbackApi {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  toast: ToastApi;
}

export const FeedbackContext = createContext<FeedbackApi | null>(null);

function useFeedback(): FeedbackApi {
  const value = useContext(FeedbackContext);
  if (!value) throw new Error('FeedbackProvider is missing');
  return value;
}

export function useConfirm() {
  return useFeedback().confirm;
}

export function useToast() {
  return useFeedback().toast;
}
