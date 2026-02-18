const DEFAULT_BASE_URL = "https://www.courtlistener.com/api/rest/v4/";
const TRANSIENT_STATUS = new Set([429, 500, 502, 503, 504]);

export const ENDPOINTS = {
  people: "people/",
  positions: "positions/",
  "political-affiliations": "political-affiliations/",
  educations: "educations/",
  "aba-ratings": "aba-ratings/",
  "retention-events": "retention-events/",
  sources: "sources/"
};

const RELATED_PERSON_ENDPOINTS = {
  positions: ENDPOINTS.positions,
  political_affiliations: ENDPOINTS["political-affiliations"],
  educations: ENDPOINTS.educations,
  aba_ratings: ENDPOINTS["aba-ratings"],
  retention_events: ENDPOINTS["retention-events"]
};

class CourtListenerApiError extends Error {
  constructor(status, message, body) {
    super(`CourtListener API error ${status}: ${message}`);
    this.name = "CourtListenerApiError";
    this.status = status;
    this.body = body;
  }
}

function buildUrl(pathOrUrl, baseUrl, params) {
  const url = pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")
    ? new URL(pathOrUrl)
    : new URL(pathOrUrl, baseUrl);

  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value === undefined || value === null || value === "") {
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((entry) => url.searchParams.append(key, String(entry)));
        return;
      }
      url.searchParams.set(key, String(value));
    });
  }

  return url;
}

async function wait(durationMs) {
  await new Promise((resolve) => setTimeout(resolve, durationMs));
}

function retryDelayMs(attempt, retryAfterHeader) {
  if (retryAfterHeader) {
    const parsed = Number(retryAfterHeader);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed * 1000;
    }
  }
  return Math.min(8000, 750 * 2 ** attempt);
}

async function requestJson({
  pathOrUrl,
  params,
  method = "GET",
  token,
  baseUrl,
  timeoutMs,
  maxRetries
}) {
  const url = buildUrl(pathOrUrl, baseUrl, params);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method,
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Token ${token}` } : {})
        },
        signal: controller.signal
      });

      const text = await response.text();
      const payload = text ? JSON.parse(text) : {};

      if (!response.ok) {
        if (TRANSIENT_STATUS.has(response.status) && attempt < maxRetries) {
          await wait(retryDelayMs(attempt, response.headers.get("Retry-After")));
          continue;
        }
        throw new CourtListenerApiError(response.status, response.statusText, payload);
      }

      return payload;
    } catch (error) {
      if (attempt < maxRetries && (error.name === "AbortError" || error instanceof TypeError)) {
        await wait(retryDelayMs(attempt));
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error("Unreachable retry loop");
}

async function paginate({ pathOrUrl, params, maxItems, context }) {
  const items = [];
  let nextPath = pathOrUrl;
  let nextParams = params;

  while (nextPath) {
    const payload = await requestJson({
      pathOrUrl: nextPath,
      params: nextParams,
      ...context
    });

    if (Array.isArray(payload?.results)) {
      for (const item of payload.results) {
        items.push(item);
        if (maxItems && items.length >= maxItems) {
          return items;
        }
      }
      nextPath = payload.next;
      nextParams = undefined;
      continue;
    }

    if (payload && typeof payload === "object") {
      items.push(payload);
    }
    break;
  }

  return items;
}

export function createCourtListenerClient({
  token,
  baseUrl = DEFAULT_BASE_URL,
  timeoutMs = 20000,
  maxRetries = 3
}) {
  const context = {
    token,
    baseUrl,
    timeoutMs,
    maxRetries
  };

  return {
    endpoints: ENDPOINTS,

    async searchPeople({ name, maxPeople = 10, includeAliases = false, filters = {} }) {
      const params = { ...filters };
      if (!includeAliases) {
        params["is_alias_of__isnull"] = "true";
      }
      if (name) {
        params["name__contains"] = name;
      }

      const people = await paginate({
        pathOrUrl: ENDPOINTS.people,
        params,
        maxItems: maxPeople,
        context
      });

      return people;
    },

    async personProfile(personId, { includeSources = false } = {}) {
      const person = await requestJson({
        pathOrUrl: `${ENDPOINTS.people}${personId}/`,
        ...context
      });

      const profile = { person };
      for (const [resultKey, endpoint] of Object.entries(RELATED_PERSON_ENDPOINTS)) {
        profile[resultKey] = await paginate({
          pathOrUrl: endpoint,
          params: { person: personId },
          context
        });
      }

      if (includeSources) {
        profile.sources = await paginate({
          pathOrUrl: ENDPOINTS.sources,
          context
        });
      }

      return profile;
    },

    async researchByName({
      name,
      maxPeople = 5,
      includeAliases = false,
      includeSources = false,
      filters = {}
    }) {
      const people = await this.searchPeople({
        name,
        maxPeople,
        includeAliases,
        filters
      });

      const profiles = [];
      for (const person of people) {
        if (!person?.id) {
          continue;
        }
        profiles.push(await this.personProfile(person.id, { includeSources }));
      }

      return {
        query: { name, maxPeople, includeAliases, includeSources, filters },
        result_count: profiles.length,
        profiles
      };
    },

    async endpointOptions(endpointKey) {
      if (!Object.prototype.hasOwnProperty.call(ENDPOINTS, endpointKey)) {
        throw new Error(
          `Unknown endpoint '${endpointKey}'. Valid values: ${Object.keys(ENDPOINTS).join(", ")}`
        );
      }
      return requestJson({
        pathOrUrl: ENDPOINTS[endpointKey],
        method: "OPTIONS",
        ...context
      });
    }
  };
}

export { CourtListenerApiError };

