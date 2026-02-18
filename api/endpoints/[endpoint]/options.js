import { courtListenerClient, ensureMethod, sendApiError } from "../../_lib/api-utils.js";

export default async function handler(req, res) {
  if (!ensureMethod(req, res, "GET")) {
    return;
  }

  try {
    const data = await courtListenerClient.endpointOptions(req.query.endpoint);
    return res.status(200).json(data);
  } catch (error) {
    return sendApiError(error, res);
  }
}

