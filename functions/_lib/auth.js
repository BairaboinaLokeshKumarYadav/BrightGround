import { errorResponse, json } from "./http.js";

const SESSION_COOKIE = "__Host-after-sunset-session";
const SESSION_HOURS = 8;
const PASSWORD_ITERATIONS = 210_000;

function bytesToHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(value) {
  return Uint8Array.from(value.match(/.{2}/g) || [], (part) => Number.parseInt(part, 16));
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function hmac(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return bytesToHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

function secureEqual(left, right) {
  const leftBytes = typeof left === "string" ? hexToBytes(left) : left;
  const rightBytes = typeof right === "string" ? hexToBytes(right) : right;
  let difference = leftBytes.length ^ rightBytes.length;
  const length = Math.max(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] || 0) ^ (rightBytes[index] || 0);
  }
  return difference === 0;
}

async function passwordHash(password, salt, iterations = PASSWORD_ITERATIONS) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const result = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt: typeof salt === "string" ? hexToBytes(salt) : salt,
    iterations,
    hash: "SHA-256"
  }, material, 256);
  return bytesToHex(new Uint8Array(result));
}

export async function makePasswordRecord(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return {
    salt: bytesToHex(salt),
    hash: await passwordHash(password, salt),
    iterations: PASSWORD_ITERATIONS
  };
}

function randomToken() {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}

function sessionCookie(token, maxAge) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function readCookie(request, name) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}

export async function createSession(env, officerId, request) {
  const token = randomToken();
  const tokenHash = bytesToHex(await digest(token));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_HOURS * 60 * 60 * 1000).toISOString();
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, officer_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).bind(tokenHash, officerId, expiresAt, now.toISOString()).run();
  await env.DB.prepare("UPDATE officers SET last_login_at = ? WHERE id = ?").bind(now.toISOString(), officerId).run();
  return json({ ok: true }, 200, {
    "Set-Cookie": sessionCookie(token, SESSION_HOURS * 60 * 60)
  });
}

export async function authenticate(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || !env.DB) return null;
  const tokenHash = bytesToHex(await digest(token));
  const row = await env.DB.prepare(`
    SELECT officers.id, officers.username, officers.role, sessions.expires_at
    FROM sessions
    JOIN officers ON officers.id = sessions.officer_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND officers.active = 1
  `).bind(tokenHash, new Date().toISOString()).first();
  return row || null;
}

export async function requireOfficer(request, env) {
  const officer = await authenticate(request, env);
  if (!officer) return { response: errorResponse("Sign in to continue.", 401) };
  return { officer };
}

export async function requireAdmin(request, env) {
  const result = await requireOfficer(request, env);
  if (result.response) return result;
  if (result.officer.role !== "admin") {
    return { response: errorResponse("Administrator access is required.", 403) };
  }
  return result;
}

export async function deleteSession(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) {
    const tokenHash = bytesToHex(await digest(token));
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
  }
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
}

export async function verifyPassword(password, officer) {
  const actual = await passwordHash(password, officer.password_salt, officer.password_iterations);
  return secureEqual(actual, officer.password_hash);
}

export async function checkPasswordConstantTime(password, officer) {
  if (officer) return verifyPassword(password, officer);
  const fakeSalt = "917f22b69ac8d037b4ea6f2b825146bb";
  await passwordHash(password, fakeSalt);
  return false;
}

export async function rateLimitKey(request, username, secret) {
  const address = request.headers.get("CF-Connecting-IP") || "unknown";
  return hmac(`${address}\n${username.toLowerCase()}`, secret);
}

export function validatePassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 200) {
    return "Use a password between 12 and 200 characters.";
  }
  return null;
}

export function validateUsername(username) {
  if (typeof username !== "string" || !/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
    return "Username must be 3–40 characters using letters, numbers, dot, underscore, or hyphen.";
  }
  return null;
}

export { PASSWORD_ITERATIONS };
