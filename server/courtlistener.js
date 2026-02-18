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

const LEGACY_NAME_FILTER_KEYS = ["name", "name__contains", "name__icontains"];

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

function normalizeLegacyPeopleFilters(inputFilters = {}) {
  const filters = { ...inputFilters };

  if ("is_alias_of__isnull" in filters) {
    const raw = String(filters.is_alias_of__isnull).toLowerCase();
    delete filters.is_alias_of__isnull;
    if (raw === "1" || raw === "true" || raw === "yes" || raw === "on") {
      filters.is_alias_of = "";
    }
  }

  if ("gender" in filters) {
    filters.gender = String(filters.gender).toLowerCase();
  }

  if ("race" in filters) {
    filters.race = String(filters.race).toLowerCase();
  }

  return filters;
}

function getEffectiveNameFilter(name, filters) {
  if (name && String(name).trim()) {
    return String(name).trim();
  }

  for (const key of LEGACY_NAME_FILTER_KEYS) {
    if (!(key in filters)) {
      continue;
    }
    const value = String(filters[key] || "").trim();
    delete filters[key];
    if (value) {
      return value;
    }
  }

  return "";
}

function hasExplicitNameFieldFilter(filters) {
  return Object.keys(filters).some((key) =>
    key.startsWith("name_first") ||
    key.startsWith("name_middle") ||
    key.startsWith("name_last") ||
    key.startsWith("name_suffix")
  );
}

function buildNameQueryVariants(name) {
  const tokenized = name
    .trim()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);

  if (tokenized.length === 0) {
    return [];
  }

  if (tokenized.length === 1) {
    const [single] = tokenized;
    return [
      { name_last__istartswith: single },
      { name_first__istartswith: single },
      { name_middle__istartswith: single }
    ];
  }

  const first = tokenized[0];
  const last = tokenized[tokenized.length - 1];

  return [
    { name_first__istartswith: first, name_last__istartswith: last },
    { name_last__istartswith: last },
    { name_first__istartswith: first }
  ];
}

function buildPersonDisplayName(person) {
  return [person?.name_first, person?.name_middle, person?.name_last, person?.name_suffix]
    .map((part) => (part || "").trim())
    .filter(Boolean)
    .join(" ");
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
      const params = normalizeLegacyPeopleFilters(filters);
      const nameFilter = getEffectiveNameFilter(name, params);

      if (!includeAliases && !("is_alias_of" in params)) {
        params.is_alias_of = "";
      }

      const explicitNameFilters = hasExplicitNameFieldFilter(params);
      if (!nameFilter || explicitNameFilters) {
        return paginate({
          pathOrUrl: ENDPOINTS.people,
          params,
          maxItems: maxPeople,
          context
        });
      }

      const merged = [];
      const seen = new Set();
      const variants = buildNameQueryVariants(nameFilter);

      for (const variant of variants) {
        const people = await paginate({
          pathOrUrl: ENDPOINTS.people,
          params: { ...params, ...variant },
          maxItems: maxPeople,
          context
        });

        for (const person of people) {
          if (!person?.id || seen.has(person.id)) {
            continue;
          }
          seen.add(person.id);
          merged.push(person);
          if (merged.length >= maxPeople) {
            break;
          }
        }

        if (merged.length >= maxPeople) {
          break;
        }
      }

      const normalizedNeedle = nameFilter.toLowerCase();
      const narrowed = merged.filter((person) =>
        buildPersonDisplayName(person).toLowerCase().includes(normalizedNeedle)
      );

      if (narrowed.length > 0) {
        return narrowed.slice(0, maxPeople);
      }
      return merged.slice(0, maxPeople);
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
