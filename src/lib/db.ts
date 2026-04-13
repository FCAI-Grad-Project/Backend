import { env } from "../config/env";

import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const pool = new PrismaPg({ connectionString: env.pg_db.connection_string });
export const db = new PrismaClient({ adapter: pool });
