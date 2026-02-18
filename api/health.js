import { ensureMethod } from "./_lib/api-utils.js";

export default async function handler(req, res) {
  if (!ensureMethod(req, res, "GET")) {
    return;
  }
  res.status(200).json({ ok: true });
}

