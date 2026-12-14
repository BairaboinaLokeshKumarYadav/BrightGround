import { checkPasswordConstantTime, createSession, rateLimitKey, verifyPassword } from "../../_lib/auth.js";
import { dbUnavailable, errorResponse, handleError, readJson, requireSameOrigin } from "../../_lib/http.js";

const WINDOW_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 10;

export async function onRequestPost({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!env.RATE_LIMIT_SECRET) return errorResponse("Officer sign-in is not configured.", 503);

  let body;
  try {
    body = await readJson(request, 4_096);
  } catch (error) {
    return errorResponse(error.message);
  }
  const username = typeof body?.username === "string" ? body.username.trim().slice(0, 40) : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || password.length > 200) return errorResponse("Enter your username and password.", 400);

  try {
    await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(new Date().toISOString()).run();
    await env.DB.prepare("DELETE FROM login_attempts WHERE window_started_at <= ?").bind(Math.floor(Date.now() / 1000) - WINDOW_SECONDS * 2).run();
    const key = await rateLimitKey(request, username, env.RATE_LIMIT_SECRET);
    const now = Math.floor(Date.now() / 1000);
    const attempts = await env.DB.prepare(`
      INSERT INTO login_attempts (throttle_key, attempt_count, window_started_at)
      VALUES (?, 1, ?)
      ON CONFLICT(throttle_key) DO UPDATE SET
        attempt_count = CASE
          WHEN window_started_at <= ? THEN 1
          ELSE attempt_count + 1
        END,
        window_started_at = CASE
          WHEN window_started_at <= ? THEN excluded.window_started_at
          ELSE window_started_at
        END
      RETURNING attempt_count
    `).bind(key, now, now - WINDOW_SECONDS, now - WINDOW_SECONDS).first();

    if (attempts.attempt_count > MAX_ATTEMPTS) {
      return errorResponse("Too many sign-in attempts. Try again in 15 minutes.", 429);
    }

    const officer = await env.DB.prepare(
      "SELECT id, username, role, password_salt, password_hash, password_iterations FROM officers WHERE username = ? COLLATE NOCASE AND active = 1"
    ).bind(username).first();
    const passwordMatches = await checkPasswordConstantTime(password, officer);
    if (!officer || !passwordMatches) {
      return errorResponse("Username or password is incorrect.", 401);
    }

    await env.DB.prepare("DELETE FROM login_attempts WHERE throttle_key = ?").bind(key).run();
    return createSession(env, officer.id, request);
  } catch (error) {
    return handleError(error);
  }
}
