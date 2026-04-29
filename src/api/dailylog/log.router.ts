import express, { type Router } from "express";
import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";

export const daily_log: Router = express.Router();

daily_log.get("/", auth_middleware, async (req: AuthRequest, res) => {
  const user = req.user!;
});
daily_log.post("/", async (req, res) => {});

daily_log.get("/:date", auth_middleware, async (req, res) => {});

daily_log.put("/:date", auth_middleware, async (req, res) => {});

daily_log.post("/:date/photo", auth_middleware, async (req, res) => {});
