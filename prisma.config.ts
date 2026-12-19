import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma 7 reads the Migrate/CLI connection from here instead of schema.prisma.
// The application connects through the pg driver adapter in src/shared/database.ts.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: { url: process.env.DATABASE_URL },
});
