import dotenv from "dotenv";

import { z } from "zod";

interface Config {
  server: {
    env_type: "production" | "testing" | "development";
    host: string;
    port: number;
    cors_origin: string;
  };
  rate_limit: {
    auth_window_ms: number;
    auth_limit: number;
    general_window_ms: number;
    general_limit: number;
  };
  llm: {
    base_url: string;
    api_key: string;
    model: string;
    rate_limit_window_secs: number;
    rate_limit_max_messages: number;
  };
  ws: {
    max_payload: number;
  };
  google?: {
    client_id: string;
    client_secret: string;
    redirect_uri: string;
  };
  mail: {
    api_key: string | undefined;
    is_sandbox: boolean | undefined;
    inbox_id: number | undefined;
    from: string | undefined;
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
  rabbitmq: {
    url: string;
  };
  object_storage: {
    endpoint: string;
    public_endpoint: string;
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
    email_verify_token_expires_in: number;
    password_reset_token_expires_in: number;
    token_resend_cooldown: number;
  };
  internal: {
    api_key: string | undefined;
  };
}

const envSchema = z.object({
  // server
  ENV_TYPE: z
    .enum(["development", "testing", "production"])
    .default("development"),
  HOST: z.string().default("localhost"),
  PORT: z.string().transform(Number).default(3000),
  CORS_ORIGIN: z.string(),

  // Google OAuth (required in production, optional in development/testing)
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),

  // auth
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  REFRESH_SECRET: z
    .string()
    .min(32, "REFRESH_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("1d"),
  REFRESH_EXPIRES_IN: z.string().transform(Number).default(604800000), // 7 days
  EMAIL_VERIFY_TOKEN_EXPIRES_IN: z.string().transform(Number).default(86400000), // 24 hours
  PASSWORD_RESET_TOKEN_EXPIRES_IN: z
    .string()
    .transform(Number)
    .default(3600000), // 1 hour
  TOKEN_RESEND_COOLDOWN: z.string().transform(Number).default(60000), // 60 seconds

  // Internal service-to-service API key (required in production)
  INTERNAL_API_KEY: z
    .string()
    .min(32, "INTERNAL_API_KEY must be at least 32 characters")
    .optional(),

  // RateLimite
  AUTH_RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default(900000),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.string().transform(Number).default(10),
  COMMON_RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default(60000),
  COMMON_RATE_LIMIT_MAX_REQUESTS: z.string().transform(Number).default(200),

  // MAIL
  MAIL_API_KEY: z.string().optional(),
  MAIL_INBOX_ID: z.string().transform(Number).optional(),
  MAIL_FROM: z.string().optional(),

  // connection strings
  POSTGRES_URL: z.string(),
  TEST_POSTGRES_URL: z.string().optional(),

  // postgreSQL
  POSTGRES_USER: z.string(),
  POSTGRES_PASSWORD: z.string(),
  POSTGRES_DB: z.string(),
  POSTGRES_HOST: z.string().default("localhost"),
  POSTGRES_PORT: z.string().transform(Number).default(5432),

  // Object Storage
  OBJECT_STORAGE_URL: z.string(),
  OBJECT_STORAGE_PUBLIC_URL: z.string().optional(),
  OBJECT_STORAGE_ACCESS_KEY: z.string(),
  OBJECT_STORAGE_SECRET_KEY: z.string(),
  OBJECT_STORAGE_USER_BUCKET: z.string().default("user"),
  OBJECT_STORAGE_MEAL_BUCKET: z.string().default("meal"),
  OBJECT_STORAGE_LOG_BUCKET: z.string().default("log"),

  // Redis
  REDIS_HOST: z.string().default("localhost"),
  REDIS_PORT: z.string().transform(Number).default(6379),

  // RabbitMQ
  RABBITMQ_URL: z.string().default("amqp://guest:guest@localhost:5672"),

  // LLM (OpenAI-compatible — works with Ollama, OpenAI, etc.)
  LLM_BASE_URL: z.string().default("http://localhost:11434/v1"),
  LLM_API_KEY: z.string().default("ollama"),
  LLM_MODEL: z.string().default("llama3.2"),
  LLM_RATE_LIMIT_WINDOW_SECS: z.string().transform(Number).default(60),
  LLM_RATE_LIMIT_MAX_MESSAGES: z.string().transform(Number).default(5),

  // WebSocket
  WS_MAX_PAYLOAD_BYTES: z.string().transform(Number).default(65536), // 64 KB
});

let cached: Config | undefined;

function loadConfig(): Config {
  if (cached) return cached;

  // Load .env into process.env on first access. dotenv never overrides vars
  // already present in the environment, so anything set earlier at runtime
  // (e.g. the test preload setting ENV_TYPE) takes precedence.
  dotenv.config();

  const parsed = envSchema
    .superRefine((data, ctx) => {
      if (data.ENV_TYPE === "production") {
        if (!data.GOOGLE_CLIENT_ID)
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "GOOGLE_CLIENT_ID is required in production",
            path: ["GOOGLE_CLIENT_ID"],
          });
        if (!data.GOOGLE_CLIENT_SECRET)
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "GOOGLE_CLIENT_SECRET is required in production",
            path: ["GOOGLE_CLIENT_SECRET"],
          });
        if (!data.GOOGLE_REDIRECT_URI)
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "GOOGLE_REDIRECT_URI is required in production",
            path: ["GOOGLE_REDIRECT_URI"],
          });
        if (!data.INTERNAL_API_KEY)
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "INTERNAL_API_KEY is required in production",
            path: ["INTERNAL_API_KEY"],
          });
      }
    })
    .parse(process.env);

  const google_configured =
    parsed.GOOGLE_CLIENT_ID &&
    parsed.GOOGLE_CLIENT_SECRET &&
    parsed.GOOGLE_REDIRECT_URI;

  cached = {
    google: google_configured
      ? {
          client_id: parsed.GOOGLE_CLIENT_ID!,
          client_secret: parsed.GOOGLE_CLIENT_SECRET!,
          redirect_uri: parsed.GOOGLE_REDIRECT_URI!,
        }
      : undefined,
    server: {
      env_type: parsed.ENV_TYPE,
      host: parsed.HOST,
      port: parsed.PORT,
      cors_origin: parsed.CORS_ORIGIN,
    },
    rate_limit: {
      auth_window_ms: parsed.AUTH_RATE_LIMIT_WINDOW_MS,
      auth_limit: parsed.AUTH_RATE_LIMIT_MAX_REQUESTS,
      general_window_ms: parsed.COMMON_RATE_LIMIT_WINDOW_MS,
      general_limit: parsed.COMMON_RATE_LIMIT_MAX_REQUESTS,
    },
    mail: {
      api_key: parsed.MAIL_API_KEY,
      is_sandbox:
        parsed.ENV_TYPE === "testing" || parsed.ENV_TYPE === "development",
      inbox_id: parsed.MAIL_INBOX_ID,
      from: parsed.MAIL_FROM,
    },
    pg_db: {
      host: parsed.POSTGRES_HOST,
      port: parsed.POSTGRES_PORT,
      name: parsed.POSTGRES_DB,
      user: parsed.POSTGRES_USER,
      password: parsed.POSTGRES_PASSWORD,
      connection_string:
        parsed.ENV_TYPE === "testing" && parsed.TEST_POSTGRES_URL
          ? parsed.TEST_POSTGRES_URL
          : parsed.POSTGRES_URL,
    },
    object_storage: {
      endpoint: parsed.OBJECT_STORAGE_URL,
      public_endpoint:
        parsed.OBJECT_STORAGE_PUBLIC_URL ?? parsed.OBJECT_STORAGE_URL,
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
    rabbitmq: {
      url: parsed.RABBITMQ_URL,
    },
    llm: {
      base_url: parsed.LLM_BASE_URL,
      api_key: parsed.LLM_API_KEY,
      model: parsed.LLM_MODEL,
      rate_limit_window_secs: parsed.LLM_RATE_LIMIT_WINDOW_SECS,
      rate_limit_max_messages: parsed.LLM_RATE_LIMIT_MAX_MESSAGES,
    },
    ws: {
      max_payload: parsed.WS_MAX_PAYLOAD_BYTES,
    },
    auth: {
      jwt_secret: parsed.JWT_SECRET,
      refresh_secret: parsed.REFRESH_SECRET,
      jwt_expires_in: parsed.JWT_EXPIRES_IN,
      refresh_expires_in: parsed.REFRESH_EXPIRES_IN,
      email_verify_token_expires_in: parsed.EMAIL_VERIFY_TOKEN_EXPIRES_IN,
      password_reset_token_expires_in: parsed.PASSWORD_RESET_TOKEN_EXPIRES_IN,
      token_resend_cooldown: parsed.TOKEN_RESEND_COOLDOWN,
    },
    internal: {
      api_key: parsed.INTERNAL_API_KEY,
    },
  };

  return cached;
}

/**
 * Lazily-built, cached config. Implemented as a Proxy so the existing
 * `env.x.y` access pattern keeps working at every call site, while the actual
 * `envSchema.parse(process.env)` is deferred to the first property access
 * instead of running at module import. This avoids import-order races where
 * env.ts would otherwise be evaluated before runtime env vars are set.
 */
export const env: Config = new Proxy({} as Config, {
  get: (_target, prop) => loadConfig()[prop as keyof Config],
  has: (_target, prop) => prop in loadConfig(),
  ownKeys: () => Reflect.ownKeys(loadConfig() as object),
  getOwnPropertyDescriptor: (_target, prop) =>
    Object.getOwnPropertyDescriptor(loadConfig(), prop),
});
