import express, { Router } from "express";
import { StatusCodes } from "http-status-codes";
import { sendSuccess } from "../../utils/send_response";

export const health_check_router: Router = express.Router();

health_check_router.get("/", (_req, res) => {
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "service is healthy",
  });
});
