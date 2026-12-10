// Test stand-in for vite-plugin-pwa's "virtual:pwa-register/react" module, which
// only exists inside a real Vite build. In tests there is never a new version.
export function useRegisterSW() {
  return {
    needRefresh: [false, () => undefined] as const,
    offlineReady: [false, () => undefined] as const,
    updateServiceWorker: async () => undefined,
  };
}
