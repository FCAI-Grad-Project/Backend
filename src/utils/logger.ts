import { env } from "../config/env";
import pino from "pino";

const isDev = env.server.env_type !== "production";

const logger = pino({
  level: "debug",
  ...(isDev && {
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:standard",
        ignore: "pid,hostname",
      },
    },
  }),
});

export default logger;
