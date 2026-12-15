import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Confirmed production API. A staging build must never point here.
 */
const PRODUCTION_API_HOSTS = ["panchayat-backend-adyy.onrender.com"];

/**
 * Fail a production build when the API base URL is missing, malformed, or is
 * the production API. Without this guard the app would silently call the
 * static site's own origin, or write to the live database.
 */
function assertProductionApiBase(apiBase: string): void {
  const fail = (reason: string): never => {
    throw new Error(
      `[build guard] ${reason}\n` +
        "Set VITE_API_BASE_URL to the deployed API, for example " +
        "https://panchayat-backend.onrender.com/api/v1",
    );
  };

  if (!apiBase) fail("VITE_API_BASE_URL is not set.");
  const normalised = apiBase.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(normalised)) fail("VITE_API_BASE_URL must be an absolute URL.");

  const url = (() => {
    try {
      return new URL(normalised);
    } catch {
      return fail("VITE_API_BASE_URL is not a valid URL.");
    }
  })();

  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    fail("VITE_API_BASE_URL must use https outside local development.");
  }
  if (PRODUCTION_API_HOSTS.includes(url.hostname.toLowerCase())) {
    fail(
      "VITE_API_BASE_URL points at the production API " +
        `(${url.hostname}). Use the staging API URL for a staging build.`,
    );
  }
  if (url.search || url.hash) fail("VITE_API_BASE_URL must not contain a query string or hash.");
  if (!url.pathname.replace(/\/+$/, "").endsWith("/api/v1")) {
    fail("VITE_API_BASE_URL must end with /api/v1.");
  }
}

// The dev server proxies API calls to the FastAPI backend so no CORS setup is
// needed locally. Production builds must set VITE_API_BASE_URL.
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const apiBase = (process.env.VITE_API_BASE_URL ?? env.VITE_API_BASE_URL ?? "").trim();

  if (command === "build") assertProductionApiBase(apiBase);

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: "0.0.0.0",
      port: 5173,
      // Additional preview hosts are supplied per process through
      // __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS, which Vite only reads when this
      // list exists. localhost and IP addresses stay allowed.
      allowedHosts: [],
      proxy: {
        "/api": {
          target: process.env.VITE_API_PROXY_TARGET || "http://localhost:8000",
          changeOrigin: true,
        },
      },
    },
  };
});
