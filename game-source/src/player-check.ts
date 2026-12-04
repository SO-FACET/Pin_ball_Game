type Widget = {
 render: (container: HTMLElement, options: Record<string, unknown>) => string;
 remove: (id: string) => void;
};
declare global { interface Window {turnstile?: Widget} }

export class PlayerCheckError extends Error {}

const dialog = () => document.getElementById('player-check') as HTMLDialogElement;
const status = () => document.getElementById('player-check-status')!;

export function showPlayerCheckMessage(message: string) {
 if (!message) return;
 status().textContent = message;
 dialog().showModal();
}

export function playerCheckToken(siteKey: string): Promise<string> {
 const panel = dialog(), container = document.getElementById('player-check-widget')!;
 status().textContent = 'Complete this check to play for points.';
 panel.showModal();
 return new Promise((resolve, reject) => {
  let script: HTMLScriptElement | undefined, widgetId: string | undefined, done = false;
  function finish(token?: string, message = '') {
   if (done) return;
   done = true;
   clearTimeout(timer);
   panel.removeEventListener('close', cancel);
   if (script) {script.onload = null; script.onerror = null; if (!window.turnstile) script.remove()}
   if (widgetId !== undefined) window.turnstile?.remove(widgetId);
   container.replaceChildren();
   if (panel.open) panel.close();
   if (token) resolve(token);
   else reject(new PlayerCheckError(message));
  }
  const cancel = () => finish();
  const failed = () => finish(undefined, 'Player verification could not finish. Close this message and press Play to try again.');
  const timer = setTimeout(failed, 120000);
  panel.addEventListener('close', cancel);
  const render = () => {
   if (done) return;
   try {
    if (!window.turnstile) return failed();
    widgetId = window.turnstile.render(container, {
     sitekey: siteKey, action: 'pinball_start', size: 'flexible', callback: (token: string) => finish(token),
     'error-callback': failed, 'expired-callback': failed, 'timeout-callback': failed
    });
   } catch {failed()}
  };
  if (window.turnstile) {render(); return}
  script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true;
  script.onload = render;
  script.onerror = failed;
  document.head.append(script);
 });
}
