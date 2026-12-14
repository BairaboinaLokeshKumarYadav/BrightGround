import { requireOfficer } from "../../../_lib/auth.js";
import { dbUnavailable, errorResponse, handleError, json, readJson, requireSameOrigin } from "../../../_lib/http.js";

const STATUSES = new Set(["Reported", "Verified", "Assigned", "Fixed", "Resident Confirmed"]);

export async function onRequestGet({ request, env, params }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const officerResult = await requireOfficer(request, env);
  if (officerResult.response) return officerResult.response;
  try {
    const report = await env.DB.prepare(`
      SELECT id, issue_type, note, latitude, longitude, status, created_at, updated_at
      FROM reports WHERE id = ?
    `).bind(params.id).first();
    if (!report) return errorResponse("Report not found.", 404);
    const { results: events } = await env.DB.prepare(`
      SELECT report_events.event_type, report_events.previous_status, report_events.new_status,
             report_events.created_at, officers.username AS officer_username
      FROM report_events
      LEFT JOIN officers ON officers.id = report_events.officer_id
      WHERE report_events.report_id = ?
      ORDER BY report_events.created_at DESC
    `).bind(params.id).all();
    return json({
      report: {
        id: report.id,
        type: report.issue_type,
        note: report.note,
        latitude: report.latitude,
        longitude: report.longitude,
        status: report.status,
        createdAt: report.created_at,
        updatedAt: report.updated_at
      },
      events
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function onRequestPatch({ request, env, params }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const officerResult = await requireOfficer(request, env);
  if (officerResult.response) return officerResult.response;

  let body;
  try {
    body = await readJson(request, 2_048);
  } catch (error) {
    return errorResponse(error.message);
  }
  if (!body || !STATUSES.has(body.status)) return errorResponse("Choose a valid report status.");
  try {
    const report = await env.DB.prepare("SELECT status FROM reports WHERE id = ?").bind(params.id).first();
    if (!report) return errorResponse("Report not found.", 404);
    if (report.status !== body.status) {
      const now = new Date().toISOString();
      await env.DB.batch([
        env.DB.prepare("UPDATE reports SET status = ?, updated_at = ? WHERE id = ?").bind(body.status, now, params.id),
        env.DB.prepare(`
          INSERT INTO report_events (id, report_id, officer_id, event_type, previous_status, new_status, created_at)
          VALUES (?, ?, ?, 'status_changed', ?, ?, ?)
        `).bind(crypto.randomUUID(), params.id, officerResult.officer.id, report.status, body.status, now)
      ]);
    }
    return json({ id: params.id, status: body.status });
  } catch (error) {
    return handleError(error);
  }
}
