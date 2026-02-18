import "dotenv/config";
import cors from "cors";
import express from "express";

import { CourtListenerApiError, createCourtListenerClient } from "./courtlistener.js";

const app = express();
const port = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json());

const courtListenerClient = createCourtListenerClient({
  token: process.env.COURTLISTENER_API_TOKEN || "",
  baseUrl: process.env.COURTLISTENER_BASE_URL || "https://www.courtlistener.com/api/rest/v4/",
  timeoutMs: Number(process.env.HTTP_TIMEOUT_MS || 20000),
  maxRetries: Number(process.env.HTTP_MAX_RETRIES || 3)
});

function parseBoolean(value, defaultValue = false) {
  if (value === undefined) {
    return defaultValue;
  }
  const normalized = String(value).toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function parseFilters(filterInput) {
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

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/people/search", async (req, res, next) => {
  try {
    const filters = parseFilters(req.query.filter);
    const maxPeople = Number(req.query.maxPeople || 10);
    const includeAliases = parseBoolean(req.query.includeAliases, false);
    const people = await courtListenerClient.searchPeople({
      name: req.query.name,
      maxPeople: Number.isFinite(maxPeople) ? maxPeople : 10,
      includeAliases,
      filters
    });
    res.json({
      query: {
        name: req.query.name || "",
        maxPeople,
        includeAliases,
        filters
      },
      result_count: people.length,
      results: people
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/people-search", async (req, res, next) => {
  try {
    const filters = parseFilters(req.query.filter);
    const maxPeople = Number(req.query.maxPeople || 10);
    const includeAliases = parseBoolean(req.query.includeAliases, false);
    const people = await courtListenerClient.searchPeople({
      name: req.query.name,
      maxPeople: Number.isFinite(maxPeople) ? maxPeople : 10,
      includeAliases,
      filters
    });
    res.json({
      query: {
        name: req.query.name || "",
        maxPeople,
        includeAliases,
        filters
      },
      result_count: people.length,
      results: people
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/people/:personId/profile", async (req, res, next) => {
  try {
    const includeSources = parseBoolean(req.query.includeSources, false);
    const personId = Number(req.params.personId);
    if (!Number.isInteger(personId)) {
      return res.status(400).json({ error: "personId must be an integer." });
    }

    const profile = await courtListenerClient.personProfile(personId, { includeSources });
    return res.json(profile);
  } catch (error) {
    return next(error);
  }
});

app.get("/api/person-profile", async (req, res, next) => {
  try {
    const includeSources = parseBoolean(req.query.includeSources, false);
    const personId = Number(req.query.personId);
    if (!Number.isInteger(personId)) {
      return res.status(400).json({ error: "personId query parameter must be an integer." });
    }

    const profile = await courtListenerClient.personProfile(personId, { includeSources });
    return res.json(profile);
  } catch (error) {
    return next(error);
  }
});

app.get("/api/research", async (req, res, next) => {
  try {
    const name = String(req.query.name || "").trim();
    if (!name) {
      return res.status(400).json({ error: "name query parameter is required." });
    }

    const filters = parseFilters(req.query.filter);
    const result = await courtListenerClient.researchByName({
      name,
      maxPeople: Number(req.query.maxPeople || 5),
      includeAliases: parseBoolean(req.query.includeAliases, false),
      includeSources: parseBoolean(req.query.includeSources, false),
      filters
    });
    return res.json(result);
  } catch (error) {
    return next(error);
  }
});

app.get("/api/endpoints/:endpoint/options", async (req, res, next) => {
  try {
    const data = await courtListenerClient.endpointOptions(req.params.endpoint);
    res.json(data);
  } catch (error) {
    next(error);
  }
});

app.get("/api/endpoint-options", async (req, res, next) => {
  try {
    const endpoint = String(req.query.endpoint || "").trim();
    if (!endpoint) {
      return res.status(400).json({ error: "endpoint query parameter is required." });
    }
    const data = await courtListenerClient.endpointOptions(endpoint);
    res.json(data);
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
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
});

app.listen(port, () => {
  console.log(`Judge Researcher API listening on http://localhost:${port}`);
});
