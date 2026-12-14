import { makePasswordRecord, requireAdmin, validatePassword, validateUsername } from "../../_lib/auth.js";
import { dbUnavailable, errorResponse, handleError, json, readJson, requireSameOrigin } from "../../_lib/http.js";

export async function onRequestGet({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const result = await requireAdmin(request, env);
  if (result.response) return result.response;
  try {
    const { results } = await env.DB.prepare(
      "SELECT id, username, role, active, created_at, last_login_at FROM officers ORDER BY created_at"
    ).all();
    return json({ officers: results });
  } catch (error) {
    return handleError(error);
  }
}

export async function onRequestPost({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const result = await requireAdmin(request, env);
  if (result.response) return result.response;

  let body;
  try {
    body = await readJson(request, 4_096);
  } catch (error) {
    return errorResponse(error.message);
  }
  const usernameError = validateUsername(body?.username);
  if (usernameError) return errorResponse(usernameError);
  const passwordError = validatePassword(body?.password);
  if (passwordError) return errorResponse(passwordError);
  if (!["admin", "officer"].includes(body.role)) return errorResponse("Choose a valid access level.");
  const role = body.role;

  try {
    const record = await makePasswordRecord(body.password);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await env.DB.prepare(`
      INSERT INTO officers (id, username, password_salt, password_hash, password_iterations, role, active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).bind(id, body.username, record.salt, record.hash, record.iterations, role, now).run();
    return json({ officer: { id, username: body.username, role, active: 1, created_at: now } }, 201);
  } catch (error) {
    if (String(error.message).includes("UNIQUE constraint failed")) {
      return errorResponse("That username is already in use.", 409);
    }
    return handleError(error);
  }
}
