import { env } from "./config/env";
import { app } from "./app";
import logger from "./utils/logger";
import { init_object_storage } from "./lib/s3";
import { startMealApprovalConsumer } from "./queues/mealApprovalConsumer";
import { initFoodDetectionPublisher } from "./queues/foodDetectionPublisher";
import { startFoodDetectionConsumer } from "./queues/foodDetectionConsumer";
import { PrismaDetectionRepository } from "./repositories/prisma/PrismaDetectionRepository";
import { PrismaMealApprovalRepository } from "./repositories/prisma/PrismaMealApprovalRepository";
import { attach_chat_websocket } from "./api/chat/chat.websocket";
import { db } from "./lib/db";
import { llm } from "./lib/llm";
import { ChatService } from "./api/chat/chat.service";
import { PrismaChatRepository } from "./repositories/prisma/PrismaChatRepository";

init_object_storage().catch((err: any) => {
  if (env.server.env_type === "development") {
    logger.error(err.message);
  } else {
    logger.error(err.message);
    process.exit(1);
  }
});

startMealApprovalConsumer(new PrismaMealApprovalRepository(db)).catch((err) => {
  logger.error(err, "Failed to start meal approval consumer");
  if (env.server.env_type === "production") process.exit(1);
});

initFoodDetectionPublisher().catch((err) => {
  logger.error(err, "Failed to initialize food detection publisher");
  if (env.server.env_type === "production") process.exit(1);
});

startFoodDetectionConsumer(new PrismaDetectionRepository(db)).catch((err) => {
  logger.error(err, "Failed to start food detection consumer");
  if (env.server.env_type === "production") process.exit(1);
});

const server = app.listen(env.server.port, () => {
  const NODE_ENV = env.server.env_type;
  const PORT = env.server.port;
  const HOST = env.server.host;
  logger.info(`Server (${NODE_ENV}) running on port http://${HOST}:${PORT}`);
});

const chat_service = new ChatService(new PrismaChatRepository(db), llm);
attach_chat_websocket(server, chat_service);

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
