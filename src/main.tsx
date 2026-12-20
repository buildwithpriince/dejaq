import "./lib/zod-jitless"; // must stay the first import
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Self-hosted fonts (bundled by Vite, served from our own origin).
// unicode-range means the browser only downloads the subsets a page uses.
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-700.css";
import "@fontsource/cormorant-sc/latin-700.css"; // passport only
import "./styles/global.css";
import "./styles/stamps.css";

import App from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

// Keeps a copy for offline visits (vite-plugins/sw.template.js). Built app only.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined); // the app works without it
  });
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
