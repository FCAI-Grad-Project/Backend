import { env } from "./config/env";
import { app } from "./app";
import logger from "./utils/logger";
import { init_object_storage } from "./lib/s3";
import { startMealApprovalConsumer } from "./queues/mealApprovalConsumer";
import { attach_chat_websocket } from "./api/chat/chat.websocket";

init_object_storage().catch((err: any) => {
  if (env.server.env_type === "development") {
    logger.error(err.message);
  } else {
    logger.error(err.message);
    process.exit(1);
  }
});

startMealApprovalConsumer().catch((err) => {
  logger.error(err, "Failed to start meal approval consumer");
  if (env.server.env_type === "production") process.exit(1);
});

const server = app.listen(env.server.port, () => {
  const NODE_ENV = env.server.env_type;
  const PORT = env.server.port;
  const HOST = env.server.host;
  logger.info(`Server (${NODE_ENV}) running on port http://${HOST}:${PORT}`);
});

attach_chat_websocket(server);

const onCloseSignal = () => {
  logger.info("sigint received, shutting down");
  server.close(() => {
    logger.info("server closed");
    process.exit();
  });
  setTimeout(() => process.exit(1), 10000).unref(); // Force shutdown after 10s
};

process.on("SIGINT", onCloseSignal);
process.on("SIGTERM", onCloseSignal);
