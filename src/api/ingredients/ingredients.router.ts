import express, { Router } from "express";

import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";

export const ingredients_router: Router = express.Router();

ingredients_router.get("/", async (req, res) => {});
ingredients_router.post("/", async (req, res) => {});

ingredients_router.get("/:ingredient_id", async (req, res) => {});

ingredients_router.put("/:ingredient_id", async (req, res) => {});

ingredients_router.delete("/:ingredient_id", async (req, res) => {});

ingredients_router.get("/:ingredient_id/alternatives", async (req, res) => {});

ingredients_router.post("/:ingredient_id/alternatives", async (req, res) => {});

ingredients_router.post(
  "/:ingredient_id/alternatives/:alt_ing_id",
  async (req, res) => {},
);
