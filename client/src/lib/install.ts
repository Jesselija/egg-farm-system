import { createStore, useStore } from './store';

/**
 * Installing the app on the phone's home screen (UI design S-29).
 *
 * - Android: Chrome fires `beforeinstallprompt`; we keep it and show our own card,
 *   whose Install button opens Chrome's install dialog.
 * - iPhone: Safari has no install dialog, so the card shows how to use
 *   Share → "Add to Home Screen".
 *
 * The Home card appears from the second time the app is opened, and not again once
 * the app is installed or the card has been closed twice.
 */

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface InstallState {
  /** Chrome's install dialog is ready to open. */
  canPrompt: boolean;
  /** Running from the home screen already. */
  installed: boolean;
  /** iPhone or iPad Safari: show the Share → Add to Home Screen steps. */
  ios: boolean;
  /** How many times the app has been opened on this phone. */
  visits: number;
  /** How many times the Home card was closed. */
  dismissals: number;
}

const VISITS_KEY = 'egg-farm.visits';
const DISMISSALS_KEY = 'egg-farm.installDismissed';

export const SHOW_FROM_VISIT = 2;
export const MAX_DISMISSALS = 2;

function readNumber(key: string): number {
  try {
    return Number(localStorage.getItem(key) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function writeNumber(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Private browsing can refuse storage; the card then simply shows again.
  }
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac, but with a touch screen.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export const install = createStore<InstallState>({
  canPrompt: false,
  installed: false,
  ios: false,
  visits: 0,
  dismissals: 0,
});

let deferred: InstallPromptEvent | null = null;

/** Call once when the app opens: counts the visit and listens for Chrome's prompt. */
export function initInstall(): void {
  const visits = readNumber(VISITS_KEY) + 1;
  writeNumber(VISITS_KEY, visits);
  install.set({
    canPrompt: false,
    installed: isStandalone(),
    ios: isIos(),
    visits,
    dismissals: readNumber(DISMISSALS_KEY),
  });
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    install.set((s) => ({ ...s, canPrompt: true }));
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    install.set((s) => ({ ...s, canPrompt: false, installed: true }));
  });
}

/** Opens Chrome's install dialog. Returns true if the person installed the app. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  install.set((s) => ({ ...s, canPrompt: false }));
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') install.set((s) => ({ ...s, installed: true }));
  return outcome === 'accepted';
}

/** The Home card was closed. */
export function dismissInstallCard(): void {
  const dismissals = install.get().dismissals + 1;
  writeNumber(DISMISSALS_KEY, dismissals);
  install.set((s) => ({ ...s, dismissals }));
}

/** Installing is possible here (an install dialog, or iPhone steps to show). */
export function canInstall(state: InstallState): boolean {
  return !state.installed && (state.canPrompt || state.ios);
}

/** Whether the Home card should show now. */
export function showInstallCard(state: InstallState): boolean {
  return canInstall(state) && state.visits >= SHOW_FROM_VISIT && state.dismissals < MAX_DISMISSALS;
}

export function useInstall(): InstallState {
  return useStore(install);
}
