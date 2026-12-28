import { defineConfig } from "vitest/config";

// Tests run the real KDFs (Argon2id m=19 MiB, PBKDF2 600k), so allow more than the 5 s default on a busy machine.
export default defineConfig({ test: { testTimeout: 30_000 } });
