import { courtListenerClient, ensureMethod, parseBoolean, parseFilters, sendApiError } from "../_lib/api-utils.js";

export default async function handler(req, res) {
  if (!ensureMethod(req, res, "GET")) {
    return;
  }

  try {
    const filters = parseFilters(req.query.filter);
    const requestedMaxPeople = Number(req.query.maxPeople || 10);
    const maxPeople = Number.isFinite(requestedMaxPeople) ? requestedMaxPeople : 10;
    const includeAliases = parseBoolean(req.query.includeAliases, false);

    const people = await courtListenerClient.searchPeople({
      name: req.query.name,
      maxPeople,
      includeAliases,
      filters
    });

    return res.status(200).json({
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
    return sendApiError(error, res);
  }
}

