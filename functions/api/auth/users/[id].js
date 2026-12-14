import { requireAdmin } from "../../../_lib/auth.js";
import { dbUnavailable, errorResponse, handleError, json, readJson, requireSameOrigin } from "../../../_lib/http.js";

export async function onRequestPatch({ request, env, params }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const result = await requireAdmin(request, env);
  if (result.response) return result.response;

  let body;
  try {
    body = await readJson(request, 2_048);
  } catch (error) {
    return errorResponse(error.message);
  }
  if (typeof body?.active !== "boolean") return errorResponse("Choose whether the account should be active.");
  try {
    const target = await env.DB.prepare("SELECT id, username, role, active FROM officers WHERE id = ?").bind(params.id).first();
    if (!target) return errorResponse("Officer account not found.", 404);
    if (Boolean(target.active) === body.active) {
      return json({ officer: { id: target.id, username: target.username, role: target.role, active: target.active } });
    }
    if (!body.active && target.id === result.officer.id) {
      return errorResponse("You cannot deactivate your own account.", 400);
    }

    const updated = await env.DB.prepare(`
      UPDATE officers SET active = ?
      WHERE id = ? AND (? = 1 OR role != 'admin' OR EXISTS (
        SELECT 1 FROM officers AS other
        WHERE other.role = 'admin' AND other.active = 1 AND other.id != officers.id
      ))
    `).bind(body.active ? 1 : 0, target.id, body.active ? 1 : 0).run();
    if (updated.meta.changes !== 1) {
      return errorResponse("The last active administrator cannot be deactivated.", 409);
    }
    if (!body.active) {
      await env.DB.prepare("DELETE FROM sessions WHERE officer_id = ?").bind(target.id).run();
    }
    return json({
      officer: { id: target.id, username: target.username, role: target.role, active: body.active ? 1 : 0 }
    });
  } catch (error) {
    return handleError(error);
  }
}
