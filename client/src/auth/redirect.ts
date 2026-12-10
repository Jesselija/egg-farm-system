import type { SessionState } from './session';

/** Where each session state is allowed to be; anything else is sent to the right screen. */
export function redirectFor(state: SessionState, path: string): string | null {
  switch (state.status) {
    case 'loading':
      return null;
    case 'needsSetup':
      return path === '/setup' ? null : '/setup';
    case 'loggedOut':
      return path === '/login' ? null : '/login';
    case 'loggedIn':
      if (state.user.mustChangePin) return path === '/change-pin' ? null : '/change-pin';
      return path === '/login' || path === '/setup' ? '/' : null;
  }
}
