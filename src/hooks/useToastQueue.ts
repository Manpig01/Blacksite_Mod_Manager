import { useState, useCallback } from 'react';
import { ToastAction, ToastMessage } from '../types';

export type ShowToastFn = (
  title: string,
  message: string,
  type?: 'success' | 'info' | 'warning' | 'error',
  action?: ToastAction
) => void;

export function useToastQueue() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast: ShowToastFn = useCallback((title, message, type = 'info', action) => {
    setToasts((prev) => {
      // Deduplicate non-action toasts with identical title & message
      const isDuplicate = !action && prev.some((t) => t.title === title && t.message === message);
      if (isDuplicate) return prev;

      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = action ? 6500 : 4000;
      setTimeout(() => {
        setToasts((curr) => curr.filter((t) => t.id !== id));
      }, durationMs);

      const next = [...prev, { id, title, message, type, action }];
      return next.length > 4 ? next.slice(next.length - 4) : next;
    });
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return {
    toasts,
    showToast,
    dismissToast,
  };
}
