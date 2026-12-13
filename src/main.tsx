import "./lib/zod-jitless"; // must stay the first import
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Self-hosted fonts (bundled by Vite, served from our own origin).
// unicode-range means the browser only downloads the subsets a page uses.
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-700.css";
import "./styles/global.css";
import "./styles/stamps.css";

import App from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
