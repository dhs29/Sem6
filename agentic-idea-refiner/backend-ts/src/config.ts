import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..", "..");

config({ path: resolve(projectRoot, ".env") });

export const settings = {
  cursorApiKey: process.env.CURSOR_API_KEY ?? "",
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 8000),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
} as const;
