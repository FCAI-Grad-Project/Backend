import { registry } from "../setup";
import { successResponse } from "../components/responses";

registry.registerPath({
  method: "get",
  path: "/api/health",
  tags: ["Health"],
  summary: "Basic health check",
  responses: { 200: successResponse("Service is up") },
});

registry.registerPath({
  method: "get",
  path: "/api/health/db",
  tags: ["Health"],
  summary: "Database connectivity check",
  responses: { 200: successResponse("Database is connected"), 503: { description: "Database unavailable" } },
});

registry.registerPath({
  method: "get",
  path: "/api/health/redis",
  tags: ["Health"],
  summary: "Redis connectivity check",
  responses: { 200: successResponse("Redis is connected"), 503: { description: "Redis unavailable" } },
});

registry.registerPath({
  method: "get",
  path: "/api/health/storage",
  tags: ["Health"],
  summary: "Object storage connectivity check",
  responses: { 200: successResponse("Storage is accessible"), 503: { description: "Storage unavailable" } },
});

registry.registerPath({
  method: "get",
  path: "/api/health/overall",
  tags: ["Health"],
  summary: "Overall system health across all services",
  responses: { 200: successResponse("Overall health status"), 503: { description: "One or more services unavailable" } },
});
