/**
 * Small guards for old in-app browsers (Baidu, older iOS WebViews …).
 * Modern browsers always take the native path.
 */

const native = typeof HTMLDialogElement === "function" && typeof HTMLDialogElement.prototype.showModal === "function";

/** Open a <dialog> modally; without native support, show it as a fixed overlay (legacy.css). */
export function openModal(d: HTMLDialogElement) {
  if (native) {
    try {
      d.showModal();
      return;
    } catch {}
  }
  d.classList.add("no-dialog");
  d.setAttribute("open", "");
}

export function closeModal(d: HTMLDialogElement) {
  if (native && d.open) {
    d.close();
    return;
  }
  if (!d.hasAttribute("open")) return;
  d.removeAttribute("open");
  d.classList.remove("no-dialog");
  d.dispatchEvent(new Event("close"));
}

export const isModalOpen = (d: HTMLDialogElement) => d.hasAttribute("open");

/** navigator.vibrate can be missing, or throw in some WebViews: never let it break a tap. */
export function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {}
}

/** Report uncaught client errors (message, place, browser) so compatibility bugs show up in logs. */
export function reportErrors() {
  let sent = 0;
  const send = (msg: string, stack?: string) => {
    if (sent++ >= 5) return;
    const body = JSON.stringify({
      msg: String(msg).slice(0, 300),
      stack: stack?.slice(0, 1200),
      path: location.pathname,
      ua: navigator.userAgent,
      legacy: document.documentElement.classList.contains("legacy"),
    });
    try {
      if (!navigator.sendBeacon?.("/api/log", body)) void fetch("/api/log", { method: "POST", body, keepalive: true }).catch(() => {});
    } catch {}
  };
  addEventListener("error", (e) => send(e.message || "error", e.error?.stack ?? `${e.filename}:${e.lineno}:${e.colno}`));
  addEventListener("unhandledrejection", (e) => send(`unhandled: ${e.reason?.message ?? e.reason}`, e.reason?.stack));
}
