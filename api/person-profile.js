import { courtListenerClient, ensureMethod, parseBoolean, sendApiError } from "./_lib/api-utils.js";

export default async function handler(req, res) {
  if (!ensureMethod(req, res, "GET")) {
    return;
  }

  try {
    const personId = Number(req.query.personId);
    if (!Number.isInteger(personId)) {
      return res.status(400).json({ error: "personId query parameter must be an integer." });
    }

    const includeSources = parseBoolean(req.query.includeSources, false);
    const profile = await courtListenerClient.personProfile(personId, { includeSources });
    return res.status(200).json(profile);
  } catch (error) {
    return sendApiError(error, res);
  }
}

