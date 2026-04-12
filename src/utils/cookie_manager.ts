import type { Response } from "express";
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
