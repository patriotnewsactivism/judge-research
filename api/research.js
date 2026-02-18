import { courtListenerClient, ensureMethod, parseBoolean, parseFilters, sendApiError } from "./_lib/api-utils.js";

export default async function handler(req, res) {
  if (!ensureMethod(req, res, "GET")) {
    return;
  }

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

    return res.status(200).json(result);
  } catch (error) {
    return sendApiError(error, res);
  }
}

