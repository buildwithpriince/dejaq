import type { Plugin } from "vite";

// Embarko's proxy replaces our CSP header with a permissive one, so the strict
// policy also ships as a <meta http-equiv> tag, which browsers enforce together
// with the header. The three hashes allow exactly Embarko's injected badge:
// its inline <script>, the <style> it writes into its shadow root, and the one
// style attribute it sets with setAttribute. Re-check them after every deploy
// with `node scripts/badge-hashes.mjs` (docs/BUILD-PROMPTS.md, Phase 2).
// frame-ancestors can't be set from a meta tag; X-Frame-Options DENY covers it.

export const BADGE_HASHES = {
  script: "'sha256-D597iuj10czYy2i7EZuqQ8Y6TvK88+XjQPxxjWmeNaI='",
  style: "'sha256-k4jpl6LuXKff69AEuVIh9VPw2gJLacufeZA/K1nJbSw='",
  styleAttr: "'sha256-tI3c3coSv3XqVvLuiCYKCKoxrE9VFhqhFaldpL0OgiE='",
} as const;

export const CSP_META_POLICY = [
  "default-src 'self'",
  `script-src 'self' ${BADGE_HASHES.script}`,
  // The attribute hash is repeated here for browsers without style-src-attr.
  `style-src 'self' ${BADGE_HASHES.style} 'unsafe-hashes' ${BADGE_HASHES.styleAttr}`,
  `style-src-attr 'unsafe-hashes' ${BADGE_HASHES.styleAttr}`,
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/** Build-only: `npm run dev` uses inline scripts for HMR and stays untouched. */
export function cspMeta(policy = CSP_META_POLICY): Plugin {
  return {
    name: "dejaq-csp-meta",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: () => [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: policy },
          injectTo: "head-prepend",
        },
      ],
    },
  };
}
