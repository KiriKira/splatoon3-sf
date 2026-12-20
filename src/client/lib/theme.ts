/** Two-state color scheme toggle: system ↔ the opposite of what is rendered now. */
const KEY = "color-scheme";
const meta = () => document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')!;
const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

export function renderedDark(): boolean {
  const c = meta().content;
  return c === "dark" || (c !== "light" && systemDark());
}

export function toggleScheme(): boolean {
  const target = renderedDark() ? "light" : "dark";
  const matchesSystem = (target === "dark") === systemDark();
  try {
    if (matchesSystem) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, target);
  } catch {}
  meta().content = matchesSystem ? "light dark" : target;
  return target === "dark";
}

export function watchScheme(cb: () => void) {
  addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    meta().content = e.newValue ?? "light dark";
    cb();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", cb);
}
