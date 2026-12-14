import { createSession, makePasswordRecord, validatePassword, validateUsername } from "../../_lib/auth.js";
import { dbUnavailable, errorResponse, handleError, json, readJson, requireSameOrigin } from "../../_lib/http.js";

export async function onRequestPost({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!env.SETUP_TOKEN) return errorResponse("Initial officer setup is disabled. Configure SETUP_TOKEN before creating the first account.", 503);

  let body;
  try {
    body = await readJson(request, 4_096);
  } catch (error) {
    return errorResponse(error.message);
  }
  if (typeof body?.token !== "string" || body.token.length > 200 || body.token !== env.SETUP_TOKEN) {
    return errorResponse("Setup token is incorrect.", 403);
  }
  const usernameError = validateUsername(body.username);
  if (usernameError) return errorResponse(usernameError);
  const passwordError = validatePassword(body.password);
  if (passwordError) return errorResponse(passwordError);

  try {
    const record = await makePasswordRecord(body.password);
    const now = new Date().toISOString();
    const result = await env.DB.prepare(`
      INSERT INTO officers (id, username, password_salt, password_hash, password_iterations, role, created_at)
      SELECT ?, ?, ?, ?, ?, 'admin', ?
      WHERE NOT EXISTS (SELECT 1 FROM officers)
    `).bind(crypto.randomUUID(), body.username, record.salt, record.hash, record.iterations, now).run();
    if (result.meta.changes !== 1) return errorResponse("Initial setup has already been completed.", 409);

    const officer = await env.DB.prepare("SELECT id FROM officers WHERE username = ? COLLATE NOCASE").bind(body.username).first();
    return createSession(env, officer.id, request);
  } catch (error) {
    if (String(error.message).includes("UNIQUE constraint failed")) {
      return errorResponse("That username is already in use.", 409);
    }
    return handleError(error);
  }
}
