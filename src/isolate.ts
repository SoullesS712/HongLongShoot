const TRIED = 'honglongshoot:isolated';

/**
 * Turns on shared memory on hosts that cannot send the headers for it, such as GitHub Pages. The page has to load once
 * more through the service worker, which happens on the first visit only. Without it the site still works, only slower.
 */
export async function isolate(): Promise<void> {
  if (!import.meta.env.PROD || window.crossOriginIsolated || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    await navigator.serviceWorker.ready;
    if (sessionStorage.getItem(TRIED)) return;
    sessionStorage.setItem(TRIED, 'yes');
    window.location.reload();
  } catch {
    // Private windows can refuse service workers.
  }
}
