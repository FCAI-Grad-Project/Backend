import dotenv from "dotenv";

import { z } from "zod";

// Load the environment variables
dotenv.config();

interface Config {
  server: {
    env_type: string;
    host: string;
    port: number;
    cors_origin: string;
  };
  rate_limiter: {
    max_requests: number;
    window_ms: number;
  };
  mail: {
    host: string;
    is_secure: boolean;
    user: string;
    pass: string;
    from: string;
  };
  pg_db: {
    host: string;
    port: number;
    name: string;
    user: string;
    password: string;
    connection_string: string;
  };
  redis: {
    host: string;
    port: number;
  };
  object_storage: {
    endpoint: string;
    access_key: string;
    secret_key: string;
    user_bucket: string;
    meal_bucket: string;
    log_bucket: string;
  };
  auth: {
    jwt_secret: string;
    refresh_secret: string;
    jwt_expires_in: string;
    refresh_expires_in: number;
  };
}

const envSchema = z.object({
  // server
  ENV_TYPE: z
    .enum(["development", "test", "production"])
    .default("development"),
  HOST: z.string().default("localhost"),
  PORT: z.string().transform(Number).default(3000),
  CORS_ORIGIN: z.string(),

  // Rate Limiting
  COMMON_RATE_LIMIT_MAX_REQUESTS: z.string().transform(Number).default(1000),
  COMMON_RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default(20),

  // auth
  JWT_SECRET: z.string(),
  REFRESH_SECRET: z.string(),
  JWT_EXPIRES_IN: z.string().default("1d"),
  REFRESH_EXPIRES_IN: z.string().transform(Number).default(604800000),

  // MAIL
  SMTP_HOST: z.string(),
  IS_SMTP_SECURE: z.string().transform(Boolean).default(false),
  MAIL_AUTH_USER: z.string(),
  MAIL_AUTH_PASS: z.string(),
  FROM_EMAIL: z.string(),

  // connection strings
  POSTGRES_URL: z.string(),

  // postgreSQL
  POSTGRES_USER: z.string(),
  POSTGRES_PASSWORD: z.string(),
  POSTGRES_DB: z.string(),
  POSTGRES_HOST: z.string().default("localhost"),
  POSTGRES_PORT: z.string().transform(Number).default(5432),

  // Object Storage
  OBJECT_STORAGE_URL: z.string(),
  OBJECT_STORAGE_ACCESS_KEY: z.string(),
  OBJECT_STORAGE_SECRET_KEY: z.string(),
  OBJECT_STORAGE_USER_BUCKET: z.string().default("user"),
  OBJECT_STORAGE_MEAL_BUCKET: z.string().default("meal"),
  OBJECT_STORAGE_LOG_BUCKET: z.string().default("log"),

  // Redis
  REDIS_HOST: z.string().default("localhost"),
  REDIS_PORT: z.string().transform(Number).default(6379),
});

const parsed = envSchema.parse(process.env);

export const env: Config = {
  server: {
    env_type: parsed.ENV_TYPE,
    host: parsed.HOST,
    port: parsed.PORT,
    cors_origin: parsed.CORS_ORIGIN,
  },
  rate_limiter: {
    max_requests: parsed.COMMON_RATE_LIMIT_MAX_REQUESTS,
    window_ms: parsed.COMMON_RATE_LIMIT_WINDOW_MS,
  },
  mail: {
    host: parsed.SMTP_HOST,
    is_secure: parsed.IS_SMTP_SECURE,
    user: parsed.MAIL_AUTH_USER,
    pass: parsed.MAIL_AUTH_PASS,
    from: parsed.FROM_EMAIL,
  },
  pg_db: {
    host: parsed.POSTGRES_HOST,
    port: parsed.POSTGRES_PORT,
    name: parsed.POSTGRES_DB,
    user: parsed.POSTGRES_USER,
    password: parsed.POSTGRES_PASSWORD,
    connection_string: parsed.POSTGRES_URL,
  },
  object_storage: {
    endpoint: parsed.OBJECT_STORAGE_URL,
    access_key: parsed.OBJECT_STORAGE_ACCESS_KEY,
    secret_key: parsed.OBJECT_STORAGE_SECRET_KEY,
    user_bucket: parsed.OBJECT_STORAGE_USER_BUCKET,
    meal_bucket: parsed.OBJECT_STORAGE_MEAL_BUCKET,
    log_bucket: parsed.OBJECT_STORAGE_LOG_BUCKET,
  },
  redis: {
    host: parsed.REDIS_HOST,
    port: parsed.REDIS_PORT,
  },
  auth: {
    jwt_secret: parsed.JWT_SECRET,
    refresh_secret: parsed.REFRESH_SECRET,
    jwt_expires_in: parsed.JWT_EXPIRES_IN,
    refresh_expires_in: parsed.REFRESH_EXPIRES_IN,
  },
};
