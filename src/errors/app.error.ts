import { StatusCodes } from "http-status-codes";

export class AppError extends Error {
  constructor(
    public override message: string,
    public statusCode: number = 500,
    public isOperational: boolean = true,
    public override name: string = "AppError",
  ) {
    super(message);
    Error.captureStackTrace(this, this.constructor);
  }
}

export class NotFoundError extends AppError {
  constructor(public override message: string) {
    super(message, StatusCodes.NOT_FOUND, true);
  }
}
