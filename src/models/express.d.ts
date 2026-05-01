// src/models/express.d.ts

import "express";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: string;
      };
      parsed: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
    }
  }
}
