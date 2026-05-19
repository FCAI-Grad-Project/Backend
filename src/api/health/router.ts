import express, { Router } from "express";
import { StatusCodes } from "http-status-codes";
import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { sendSuccess, sendError } from "../../utils/send_response";
import { db } from "../../lib/db";
import { redis } from "../../lib/redis";
import { s3, USER_BUCKET } from "../../lib/s3";

export const health_check_router: Router = express.Router();

health_check_router.get("/", (_req, res) => {
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "service is healthy",
  });
});

health_check_router.get("/db", async (_req, res) => {
  try {
    await db.$queryRaw`SELECT 1`;
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "database is healthy",
    });
  } catch {
    return sendError({
      res,
      statusCode: StatusCodes.SERVICE_UNAVAILABLE,
      message: "database is unhealthy",
    });
  }
});

health_check_router.get("/redis", async (_req, res) => {
  try {
    await redis.ping();
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "redis is healthy",
    });
  } catch {
    return sendError({
      res,
      statusCode: StatusCodes.SERVICE_UNAVAILABLE,
      message: "redis is unhealthy",
    });
  }
});

health_check_router.get("/storage", async (_req, res) => {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: USER_BUCKET }));
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "storage is healthy",
    });
  } catch {
    return sendError({
      res,
      statusCode: StatusCodes.SERVICE_UNAVAILABLE,
      message: "storage is unhealthy",
    });
  }
});

health_check_router.get("/overall", async (_req, res) => {
  const [db_result, redis_result, storage_result] = await Promise.allSettled([
    db.$queryRaw`SELECT 1`,
    redis.ping(),
    s3.send(new HeadBucketCommand({ Bucket: USER_BUCKET })),
  ]);

  const services = {
    database: db_result.status === "fulfilled" ? "healthy" : "unhealthy",
    redis: redis_result.status === "fulfilled" ? "healthy" : "unhealthy",
    storage: storage_result.status === "fulfilled" ? "healthy" : "unhealthy",
  };

  const all_healthy = Object.values(services).every((s) => s === "healthy");

  return sendSuccess({
    res,
    statusCode: all_healthy ? StatusCodes.OK : StatusCodes.SERVICE_UNAVAILABLE,
    message: all_healthy
      ? "all services are healthy"
      : "some services are unhealthy",
    data: services,
  });
});
