import type { Response } from "express";
import type { IAPIResponse, IErrorResponse, FieldError } from "../models/response.types.ts";

type SendSuccessParams<T> = {
  res: Response;
  data?: T;
  message?: string;
  statusCode?: number;
};

export const sendSuccess = <T>({
  res,
  data,
  message,
  statusCode = 200,
}: SendSuccessParams<T>): Response<IAPIResponse<T>> => {
  const responseBody: IAPIResponse<T> = {
    success: true,
    statusCode: statusCode,
    data: data,
    message: message,
    timestamp: new Date().toISOString(),
  };

  return res.status(statusCode).json(responseBody);
};

type SendErrorParams = {
  res: Response;
  statusCode?: number;
  message?: string;
  errors?: FieldError[];
};

export const sendError = ({
  res,
  statusCode = 500,
  message,
  errors = [],
}: SendErrorParams): Response<IErrorResponse> => {
  const responseBody: IErrorResponse = {
    success: false,
    statusCode: statusCode,
    message: message,
    errors: errors,
    timestamp: new Date().toISOString(),
  };
  return res.status(statusCode).json(responseBody);
};

type CookieParams = {
  res: Response;
  cookieName: string;
  value: any;
  maxAge: number;
  isSecure: boolean;
};

export const setCookie = ({
  res,
  cookieName,
  value,
  maxAge,
  isSecure,
}: CookieParams) => {
  res.cookie(cookieName, value, {
    httpOnly: true,
    secure: isSecure,
    sameSite: "strict",
    maxAge: maxAge,
  });
};
