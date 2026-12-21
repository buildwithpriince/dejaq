import type { Plugin } from "vite";

/**
 * Starts the headline font's download with the page instead of when the CSS first needs it,
 * so the big wordmark doesn't jump when the font arrives (a layout shift of 0.1 on a slow phone).
 * Only the latin file of Bricolage Grotesque: the one every first screen uses.
 */
export function fontPreload(): Plugin {
  return {
    name: "dejaq-font-preload",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        const font = Object.keys(ctx.bundle ?? {}).find((f) => /bricolage-grotesque-latin-opsz-normal-.*\.woff2$/.test(f));
        if (!font) return [];
        return [{ tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", crossorigin: "", href: `/${font}` }, injectTo: "head-prepend" }];
      },
    },
  };
}
