import { registry } from "../setup";

registry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
  description: "JWT access token obtained from /api/auth/login or /api/auth/refresh",
});
