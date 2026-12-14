import { authenticate } from "../../_lib/auth.js";
import { dbUnavailable, handleError, json } from "../../_lib/http.js";

export async function onRequestGet({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  try {
    const officer = await authenticate(request, env);
    if (officer) return json({ officer: { id: officer.id, username: officer.username, role: officer.role } });
    const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM officers").first();
    return json({ officer: null, setupRequired: count.count === 0 });
  } catch (error) {
    return handleError(error);
  }
}
