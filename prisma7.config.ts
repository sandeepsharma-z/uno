import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Client generation does not need a live database. Production migrations and
    // runtime still require DATABASE_URL to be configured explicitly.
    url: process.env.DATABASE_URL ?? "mysql://build:build@127.0.0.1:3306/unobash_build",
  },
});
