import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyTheme, loadTheme } from "./theme";
import { mediaMatches } from "./useMediaQuery";
// Fonts are bundled with the app (no font CDN), so the page works offline and makes no outside requests.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/source-serif-4/opsz.css";
import "./styles.css";

// Apply the saved theme before the first render, so a dark-theme user never sees a white flash.
applyTheme(document.documentElement, loadTheme(localStorage, mediaMatches("(prefers-color-scheme: dark)")));

const root = document.getElementById("root");
if (!root) throw new Error("index.html is missing <div id=\"root\">");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
