import { requireOfficer } from "../../_lib/auth.js";
import { dbUnavailable, errorResponse, handleError, json } from "../../_lib/http.js";

function asOfficerReport(row) {
  return {
    id: row.id,
    type: row.issue_type,
    note: row.note,
    latitude: row.latitude,
    longitude: row.longitude,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function onRequestGet({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const result = await requireOfficer(request, env);
  if (result.response) return result.response;
  try {
    const url = new URL(request.url);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 100));
    const offset = Math.min(1_000_000, Math.max(0, Number(url.searchParams.get("offset")) || 0));
    const total = await env.DB.prepare("SELECT COUNT(*) AS count FROM reports").first();
    const { results } = await env.DB.prepare(`
      SELECT id, issue_type, note, latitude, longitude, status, created_at, updated_at
      FROM reports ORDER BY created_at DESC LIMIT ? OFFSET ?
    `).bind(limit, offset).all();
    return json({ reports: results.map(asOfficerReport), total: total.count, limit, offset });
  } catch (error) {
    return handleError(error);
  }
}
