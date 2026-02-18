import { CourtListenerApiError, createCourtListenerClient } from "../../server/courtlistener.js";

export const courtListenerClient = createCourtListenerClient({
  token: process.env.COURTLISTENER_API_TOKEN || "",
  baseUrl: process.env.COURTLISTENER_BASE_URL || "https://www.courtlistener.com/api/rest/v4/",
  timeoutMs: Number(process.env.HTTP_TIMEOUT_MS || 20000),
  maxRetries: Number(process.env.HTTP_MAX_RETRIES || 3)
});

export function parseBoolean(value, defaultValue = false) {
  if (value === undefined) {
    return defaultValue;
  }
  const normalized = String(value).toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

export function parseFilters(filterInput) {
  const raw = Array.isArray(filterInput) ? filterInput : filterInput ? [filterInput] : [];
  const filters = {};

  raw.forEach((entry) => {
    const index = entry.indexOf("=");
    if (index < 1) {
      throw new Error(`Invalid filter '${entry}'. Use key=value.`);
    }
    const key = entry.slice(0, index).trim();
    const value = entry.slice(index + 1).trim();
    if (!key) {
      throw new Error(`Invalid filter '${entry}'. Empty key.`);
    }
    if (key === "gender") {
      filters[key] = value.toLowerCase();
      return;
    }
    if (key === "race") {
      filters[key] = value.toLowerCase();
      return;
    }
    if (key === "is_alias_of__isnull") {
      const normalized = value.toLowerCase();
      if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") {
        filters.is_alias_of = "";
      }
      return;
    }
    filters[key] = value;
  });

  return filters;
}

export function ensureMethod(req, res, method = "GET") {
  if (req.method === method) {
    return true;
  }
  res.status(405).json({ error: `Method ${req.method} not allowed.` });
  return false;
}

export function sendApiError(error, res) {
  if (error instanceof CourtListenerApiError) {
    return res.status(error.status || 502).json({
      error: error.message,
      detail: error.body
    });
  }

  if (error instanceof SyntaxError) {
    return res.status(400).json({ error: "Invalid JSON response or request body." });
  }

  return res.status(500).json({ error: error.message || "Unexpected server error." });
}
