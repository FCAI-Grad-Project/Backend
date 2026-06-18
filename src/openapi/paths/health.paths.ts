import { registry } from "../setup";
import { successResponse } from "../components/responses";

registry.registerPath({
  method: "get",
  path: "/api/health",
  tags: ["Health"],
  summary: "Basic health check",
  responses: {
    200: successResponse("Service is up", { status: "ok", uptime_s: 18342 }),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/health/db",
  tags: ["Health"],
  summary: "Database connectivity check",
  responses: { 200: successResponse("Database is connected", { status: "ok", latency_ms: 4 }), 503: { description: "Database unavailable" } },
});

registry.registerPath({
  method: "get",
  path: "/api/health/redis",
  tags: ["Health"],
  summary: "Redis connectivity check",
  responses: { 200: successResponse("Redis is connected", { status: "ok", latency_ms: 2 }), 503: { description: "Redis unavailable" } },
});

registry.registerPath({
  method: "get",
  path: "/api/health/storage",
  tags: ["Health"],
  summary: "Object storage connectivity check",
  responses: { 200: successResponse("Storage is accessible", { status: "ok", bucket: "fitebite" }), 503: { description: "Storage unavailable" } },
});

registry.registerPath({
  method: "get",
  path: "/api/health/overall",
  tags: ["Health"],
  summary: "Overall system health across all services",
  responses: {
    200: successResponse("Overall health status", {
      status: "ok",
      services: { database: "ok", redis: "ok", storage: "ok" },
    }),
    503: { description: "One or more services unavailable" },
  },
});
