export interface Toast { id: number; text: string; kind: "info" | "error" | "ok" }

let seq = 0;
export const toasts = $state<Toast[]>([]);

export function toast(text: string, kind: Toast["kind"] = "info", ms = 2600) {
  const id = ++seq;
  toasts.push({ id, text, kind });
  if (toasts.length > 3) toasts.splice(0, toasts.length - 3);
  setTimeout(() => {
    const i = toasts.findIndex((t) => t.id === id);
    if (i >= 0) toasts.splice(i, 1);
  }, ms);
}
