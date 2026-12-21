/** Two-state color scheme toggle: system ↔ the opposite of what is rendered now. */
const KEY = "color-scheme";
const meta = () => document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')!;
const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

/** The meta tag drives modern CSS; the data attribute is for the legacy fallback stylesheet. */
function setScheme(content: string) {
  meta().content = content;
  if (content === "light dark") delete document.documentElement.dataset.scheme;
  else document.documentElement.dataset.scheme = content;
}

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
  setScheme(matchesSystem ? "light dark" : target);
  return target === "dark";
}

export function watchScheme(cb: () => void) {
  addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    setScheme(e.newValue ?? "light dark");
    cb();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", cb);
}
