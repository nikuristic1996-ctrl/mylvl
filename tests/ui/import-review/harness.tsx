// Mounts the real ImportPage for tests/importReviewUi.test.mjs. The OCR engine
// is replaced by a fake Tesseract module through Playwright request routing;
// saving is recorded instead of sent anywhere.
import React from "react";
import ReactDOM from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ImportPage } from "../../../src/pages/ImportPage";
import { LanguageProvider } from "../../../src/i18n/i18nProvider";
import "../../../src/style.css";

declare global { interface Window { __saved: unknown[] } }
window.__saved = [];

ReactDOM.createRoot(document.getElementById("root")!).render(
  <MemoryRouter>
    <LanguageProvider>
      <ImportPage userId="00000000-0000-4000-8000-000000000001" activities={[]} heightCm={180}
        addActivity={async (activity) => { window.__saved.push(activity); return true; }} />
    </LanguageProvider>
  </MemoryRouter>,
);
