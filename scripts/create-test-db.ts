import "dotenv/config";
import { Client } from "pg";

const testUrl = process.env.TEST_POSTGRES_URL;
if (!testUrl) {
  console.error("TEST_POSTGRES_URL is not set in .env");
  process.exit(1);
}

const parsed = new URL(testUrl);
const dbName = parsed.pathname.slice(1);

const adminUrl = new URL(testUrl);
adminUrl.pathname = "/postgres";

const client = new Client({ connectionString: adminUrl.toString() });
await client.connect();

try {
  await client.query(`CREATE DATABASE "${dbName}"`);
  console.log(`✅ Created test database: ${dbName}`);
} catch (e: any) {
  if (e.code === "42P04") {
    console.log(`ℹ️  Test database already exists: ${dbName}`);
  } else {
    throw e;
  }
} finally {
  await client.end();
}
