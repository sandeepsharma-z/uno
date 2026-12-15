import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "./generated/prisma/client.js";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "mysql://invalid:invalid@127.0.0.1:3306/invalid");
const adapter = new PrismaMariaDb({
  host: databaseUrl.hostname,
  port: Number(databaseUrl.port || 3306),
  user: decodeURIComponent(databaseUrl.username),
  password: decodeURIComponent(databaseUrl.password),
  database: decodeURIComponent(databaseUrl.pathname.replace(/^\//, "")),
  connectionLimit: 15,
  acquireTimeout: 15_000,
  connectTimeout: 10_000,
  idleTimeout: 300,
  allowPublicKeyRetrieval: true,
});

export const db = new PrismaClient({
  adapter,
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});
