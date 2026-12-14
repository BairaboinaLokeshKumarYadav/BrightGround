import { dbUnavailable, errorResponse, handleError, json, readJson, requireSameOrigin } from "../_lib/http.js";
import { rateLimitKey } from "../_lib/auth.js";

const ISSUE_TYPES = new Set([
  "Broken streetlight",
  "No floodlight",
  "Flickering light",
  "Unsafe dark corner",
  "Other lighting issue"
]);

function asPublicReport(row) {
  return {
    id: row.id,
    type: row.issue_type,
    status: row.status,
    createdAt: row.created_at,
    latitude: row.latitude,
    longitude: row.longitude
  };
}

export async function onRequestGet({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  try {
    const { results } = await env.DB.prepare(
      `SELECT id, issue_type, status, created_at,
        CASE WHEN location_public = 1 THEN latitude ELSE NULL END AS latitude,
        CASE WHEN location_public = 1 THEN longitude ELSE NULL END AS longitude
       FROM reports ORDER BY created_at DESC LIMIT 100`
    ).all();
    return json({ reports: results.map(asPublicReport) });
  } catch (error) {
    return handleError(error);
  }
}

export async function onRequestPost({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!env.RATE_LIMIT_SECRET) return errorResponse("Report submission is not configured.", 503);

  let body;
  try {
    body = await readJson(request, 8_192);
  } catch (error) {
    return errorResponse(error.message);
  }
  if (!body || !ISSUE_TYPES.has(body.type)) return errorResponse("Choose a valid lighting issue.");
  if (typeof body.note !== "string" || body.note.length > 240) return errorResponse("Notes must be 240 characters or fewer.");
  if (body.website) return json({ ok: true }, 201);

  const hasLatitude = body.latitude !== null && body.latitude !== undefined && body.latitude !== "";
  const hasLongitude = body.longitude !== null && body.longitude !== undefined && body.longitude !== "";
  if (hasLatitude !== hasLongitude) return errorResponse("Provide both coordinates or leave both blank.");
  const latitude = hasLatitude ? Number(body.latitude) : null;
  const longitude = hasLongitude ? Number(body.longitude) : null;
  if (hasLatitude && (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180)) {
    return errorResponse("Location coordinates are invalid.");
  }
  if (hasLatitude && body.publicLocationConsent !== true) {
    return errorResponse("Confirm that the exact location can be shown publicly on the map.");
  }
  const locationPublic = hasLatitude ? 1 : 0;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    const throttleKey = await rateLimitKey(request, "report-submission", env.RATE_LIMIT_SECRET);
    const nowSeconds = Math.floor(Date.now() / 1000);
    await env.DB.prepare("DELETE FROM report_attempts WHERE window_started_at <= ?")
      .bind(nowSeconds - 7200).run();
    const attempts = await env.DB.prepare(`
      INSERT INTO report_attempts (throttle_key, attempt_count, window_started_at)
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
    `).bind(throttleKey, nowSeconds, nowSeconds - 3600, nowSeconds - 3600).first();
    if (attempts.attempt_count > 20) {
      return errorResponse("Too many reports from this network. Please try again later.", 429);
    }
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO reports (id, issue_type, note, latitude, longitude, location_public, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'Reported', ?, ?)
      `).bind(id, body.type, body.note.trim(), latitude, longitude, locationPublic, now, now),
      env.DB.prepare(`
        INSERT INTO report_events (id, report_id, event_type, new_status, created_at)
        VALUES (?, ?, 'reported', 'Reported', ?)
      `).bind(crypto.randomUUID(), id, now)
    ]);
    return json({ id, status: "Reported", createdAt: now }, 201);
  } catch (error) {
    return handleError(error);
  }
}
