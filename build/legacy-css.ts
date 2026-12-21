/**
 * Fallback stylesheet for old browsers (in-app browsers such as Baidu's, iOS < 17.5 …).
 *
 * The main stylesheet is left exactly as it is: modern browsers never load this file.
 * At build time we derive `legacy-*.css` from it:
 *   - lightningcss lowers what it can for old targets (light-dark(), nesting, inset, …);
 *   - `:where(X)` (Svelte's scoping uses it a lot) becomes `X` (without :where support the
 *     whole rule is dropped, e.g. the invisible tap layer on seat cards loses its size);
 *   - color-mix() with variables can't be computed ahead of time, so it is approximated
 *     by its dominant color (subtle tints disappear, nothing becomes unreadable);
 *   - dvh → vh; theme toggle via a data attribute instead of :has().
 * A tiny inline script loads it only when the browser lacks one of those features.
 */
import { transform } from "lightningcss";
import type { Plugin } from "vite";

const v = (major: number, minor = 0) => (major << 16) | (minor << 8);
const TARGETS = { chrome: v(70), safari: v(12), firefox: v(68), edge: v(79), ios_saf: v(12) };

function approximateColorMix(css: string): string {
  // color-mix(in <space>, A N%, B) → A if N ≥ 50 else B (innermost first, repeat for nesting)
  const re = /color-mix\(\s*in [a-z-]+\s*,\s*((?:[^,()]|\([^()]*\))+?)\s+(\d+(?:\.\d+)?)%\s*,\s*((?:[^,()]|\([^()]*\))+?)\s*\)/g;
  let prev;
  do {
    prev = css;
    css = css.replace(re, (_, a: string, pct: string, b: string) => (Number(pct) >= 50 ? a : b).trim());
  } while (css !== prev);
  return css;
}

export function legacyCss(): Plugin {
  // Fixed name (no hash) so index.html can point at it before the bundle exists;
  // served with revalidation (see public/_headers).
  const legacyFile = "legacy.css";
  return {
    name: "legacy-css",
    apply: "build",
    enforce: "post", // the CSS asset only exists once Vite's own CSS plugin has run
    generateBundle(_, bundle) {
      const main = Object.values(bundle).find((f) => f.type === "asset" && f.fileName.endsWith(".css"));
      if (!main || main.type !== "asset") return;
      const src = String(main.source);
      const { code } = transform({
        filename: main.fileName,
        code: Buffer.from(src),
        minify: true,
        targets: TARGETS,
        errorRecovery: true,
      });
      let css = code.toString();
      // :where(X) → X (raises specificity a little; only old browsers ever see this file)
      css = css.replace(/:where\(((?:[^()]|\([^()]*\))*)\)/g, "$1");
      // :is(X) with a single simple argument → X (no :is before Chrome 88 / Safari 14)
      css = css.replace(/:is\(([^(),]+)\)/g, "$1");
      css = approximateColorMix(css);
      css = css.replace(/(\d+(?:\.\d+)?)[ds]vh\b/g, "$1vh");
      css += ":root[data-scheme=dark]{color-scheme:dark;--lightningcss-light: ;--lightningcss-dark:initial}";
      css += ":root[data-scheme=light]{color-scheme:light;--lightningcss-light:initial;--lightningcss-dark: }";
      css += "dialog:not([open]){display:none}";
      // No native <dialog>: a fixed, centred overlay; the outline stands in for ::backdrop.
      css += "dialog.no-dialog{position:fixed;z-index:1000;top:0;right:0;bottom:0;left:0;margin:auto;height:-webkit-fit-content;height:fit-content;max-height:100vh;overflow:auto;outline:100vmax solid rgba(10,8,14,.6);opacity:1}";
      css += "dialog.no-dialog.sheet{margin:auto auto 0}";
      css += "dialog.no-dialog.reveal{height:100vh;outline:0;background:rgba(12,10,18,.92)}";
      this.emitFile({ type: "asset", fileName: legacyFile, source: css });
    },
    transformIndexHtml: {
      order: "post",
      handler() {
        // ES5 only: this must run on the browsers it is for.
        const js =
          "(function(){var c=window.CSS,ok=false;try{ok=!!(c&&c.supports&&c.supports('color','light-dark(red,red)')&&" +
          "c.supports('color','color-mix(in srgb,red,red)')&&c.supports('selector(:where(a))'))}catch(e){}" +
          "if(ok)return;document.documentElement.className+=' legacy';var l=document.createElement('link');" +
          `l.rel='stylesheet';l.href='/${legacyFile}';document.head.appendChild(l)})();`;
        return [{ tag: "script", children: js, injectTo: "body" }];
      },
    },
  };
}
