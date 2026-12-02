'use client';

import { useEffect } from 'react';
import { useExperienceStore } from '@/store/useExperienceStore';

export function Toast() {
  const toast = useExperienceStore((s) => s.toast);
  const clearToast = useExperienceStore((s) => s.clearToast);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(clearToast, 3200);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  return (
    <div
      id="toast"
      role="status"
      aria-live="polite"
      className={toast ? 'visible' : undefined}
    >
      {toast?.message ?? ''}
    </div>
  );
}
