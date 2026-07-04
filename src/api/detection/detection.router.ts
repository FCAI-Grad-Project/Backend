import express, { Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { makeDetectionController } from "./detection.controller";
import { DetectionService } from "./detection.service";
import { PrismaDetectionRepository } from "../../repositories/prisma/PrismaDetectionRepository";
import { S3StorageService } from "../../lib/s3.adapter";
import { db } from "../../lib/db";
import { upload } from "../../middleware/upload.handler";
import { detectionPublisher } from "../../queues";
import { validateRequest } from "../../middleware/validateRequest";
import { PaginationSchema } from "../../models/DTOs/shared.types";

export const detectionRouter: Router = express.Router();

export const detection_repo = new PrismaDetectionRepository(db);
export const detection_service = new DetectionService(
  detection_repo,
  new S3StorageService(),
  detectionPublisher,
);
const controller = makeDetectionController(detection_service);

detectionRouter.post("/",     auth_middleware, upload.single("file"), controller.submit);
detectionRouter.get("/",      auth_middleware, validateRequest(PaginationSchema, "query"), controller.get_history);
detectionRouter.get("/:id",   auth_middleware, controller.get_result);
