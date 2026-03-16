import express, { Router } from "express";
import { StatusCodes } from "http-status-codes";

export const health_check_router: Router = express.Router();

health_check_router.get("/", (_req, res) => {
  res.status(StatusCodes.OK).send("service is healthy");
});
