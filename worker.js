import * as authLogin from "./functions/api/auth/login.js";
import * as authLogout from "./functions/api/auth/logout.js";
import * as authMe from "./functions/api/auth/me.js";
import * as authSetup from "./functions/api/auth/setup.js";
import * as authUsers from "./functions/api/auth/users.js";
import * as authUser from "./functions/api/auth/users/[id].js";
import * as officerReports from "./functions/api/officer/reports.js";
import * as officerReport from "./functions/api/officer/reports/[id].js";
import * as reports from "./functions/api/reports.js";
import { errorResponse, json } from "./functions/_lib/http.js";

const routes = [
  { pattern: /^\/api\/reports$/, module: reports },
  { pattern: /^\/api\/officer\/reports$/, module: officerReports },
  { pattern: /^\/api\/officer\/reports\/([^/]+)$/, module: officerReport, param: "id" },
  { pattern: /^\/api\/auth\/login$/, module: authLogin },
  { pattern: /^\/api\/auth\/logout$/, module: authLogout },
  { pattern: /^\/api\/auth\/me$/, module: authMe },
  { pattern: /^\/api\/auth\/setup$/, module: authSetup },
  { pattern: /^\/api\/auth\/users$/, module: authUsers },
  { pattern: /^\/api\/auth\/users\/([^/]+)$/, module: authUser, param: "id" }
];

function findRoute(pathname) {
  for (const route of routes) {
    const match = pathname.match(route.pattern);
    if (match) {
      return {
        ...route,
        params: route.param ? { [route.param]: decodeURIComponent(match[1]) } : {}
      };
    }
  }
  return null;
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== "/api" && !pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    let route;
    try {
      route = findRoute(pathname);
    } catch {
      return errorResponse("Invalid route parameter.", 400);
    }
    if (!route) return errorResponse("API route not found.", 404);

    const method = request.method.toLowerCase();
    const handlerName = `onRequest${method[0].toUpperCase()}${method.slice(1)}`;
    const handler = route.module[handlerName];
    if (!handler) {
      const allowedMethods = Object.keys(route.module)
        .filter((name) => name.startsWith("onRequest"))
        .map((name) => name.slice("onRequest".length).toUpperCase());
      return new Response(null, {
        status: 405,
        headers: { Allow: allowedMethods.join(", ") }
      });
    }

    try {
      return await handler({ request, env, params: route.params });
    } catch (error) {
      console.error("Worker request failed.", error);
      return json({ error: "The request could not be completed. Please try again." }, 500);
    }
  }
};
