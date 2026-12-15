import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ToastProvider } from "./components/ui/toast";
import { API_BASE_CONFIGURED } from "./lib/api";
import { AuthProvider } from "./lib/auth";
import { I18nProvider } from "./lib/i18n";
import { ThemeProvider } from "./lib/theme";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

const rootElement = document.getElementById("root")!;

if (import.meta.env.PROD && !API_BASE_CONFIGURED) {
  // Never fall back to the static site's own origin in production.
  rootElement.innerHTML = `
    <div style="max-width:34rem;margin:15vh auto;padding:1.5rem;font-family:system-ui,sans-serif;line-height:1.6;color:#0e2438">
      <h1 style="font-size:1.25rem;margin:0 0 .5rem">Configuration error</h1>
      <p style="margin:0">This deployment is missing <code>VITE_API_BASE_URL</code>.
      Set it to the API address, for example
      <code>https://panchayat-backend.onrender.com/api/v1</code>, then rebuild the site.</p>
    </div>`;
} else {
  createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <I18nProvider>
          <ToastProvider>
            <BrowserRouter>
              <AuthProvider>
                <App />
              </AuthProvider>
            </BrowserRouter>
          </ToastProvider>
        </I18nProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
  );
}
