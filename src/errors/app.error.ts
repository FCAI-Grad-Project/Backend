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

export class ConflictError extends AppError {
  constructor(public override message: string) {
    super(message, StatusCodes.CONFLICT, true);
  }
}

export class ForbiddenError extends AppError {
  constructor(public override message: string) {
    super(message, StatusCodes.FORBIDDEN, true);
  }
}

export class UnauthorizedError extends AppError {
  constructor(public override message: string) {
    super(message, StatusCodes.UNAUTHORIZED, true);
  }
}

export class BadRequestError extends AppError {
  constructor(public override message: string) {
    super(message, StatusCodes.BAD_REQUEST, true);
  }
}

export class UnprocessableError extends AppError {
  constructor(public override message: string) {
    super(message, StatusCodes.UNPROCESSABLE_ENTITY, true);
  }
}
