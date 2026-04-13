import Redis from "ioredis";
import { env } from "../config/env";

export const redis = new Redis({
  port: env.redis.port,
  host: env.redis.host,
});

// redis.set("mykey", "value"); // Returns a promise which resolves to "OK" when the command succeeds.

// redis.get("mykey").then((result) => {
//   console.log(result); // Prints "value"
// });
