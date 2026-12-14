import { deleteSession } from "../../_lib/auth.js";
import { dbUnavailable, handleError, requireSameOrigin } from "../../_lib/http.js";

export async function onRequestPost({ request, env }) {
  const unavailable = dbUnavailable(env);
  if (unavailable) return unavailable;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    return await deleteSession(request, env);
  } catch (error) {
    return handleError(error);
  }
}
