import { courtListenerClient, ensureMethod, sendApiError } from "./_lib/api-utils.js";

export default async function handler(req, res) {
  if (!ensureMethod(req, res, "GET")) {
    return;
  }

  try {
    const endpoint = String(req.query.endpoint || "").trim();
    if (!endpoint) {
      return res.status(400).json({ error: "endpoint query parameter is required." });
    }

    const data = await courtListenerClient.endpointOptions(endpoint);
    return res.status(200).json(data);
  } catch (error) {
    return sendApiError(error, res);
  }
}

