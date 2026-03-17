import express, { Router } from "express";
import { StatusCodes } from "http-status-codes";
import { successResponse } from "../../models/response.types";

export const health_check_router: Router = express.Router();

health_check_router.get("/", (_req, res) => {
  return res.status(StatusCodes.OK).send(
    successResponse({
      statusCode: StatusCodes.OK,
      message: "service is healthy",
    }),
  );
});
