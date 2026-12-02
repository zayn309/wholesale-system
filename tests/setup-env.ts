import { TEST_SESSION_SECRET, testDatabaseUrl } from "./test-env";

// Runs before each test file, before the app's modules are imported:
// point the Prisma client at the test database and use a test session secret.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.SESSION_SECRET = TEST_SESSION_SECRET;
