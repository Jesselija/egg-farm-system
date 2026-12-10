import { createStore } from './store';

/** Short messages at the bottom of the screen for about 2 seconds (UI design 6). */
export interface Toast {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'warning';
}

export const toasts = createStore<Toast[]>([]);

let nextId = 1;

export function showToast(text: string, tone: Toast['tone'] = 'success', durationMs = 2500): void {
  const id = nextId;
  nextId += 1;
  toasts.set((list) => [...list, { id, text, tone }]);
  setTimeout(() => toasts.set((list) => list.filter((toast) => toast.id !== id)), durationMs);
}
