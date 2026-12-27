export interface Config {
  port: number;
  databasePath: string;
  jwtSecret: Uint8Array;
}

const MIN_JWT_SECRET_BYTES = 32;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${env.PORT}`);
  }
  return {
    port,
    databasePath: loadDatabasePath(env),
    jwtSecret: loadJwtSecret(env),
  };
}

// Used alone by scripts that need the database but not JWT_SECRET.
export function loadDatabasePath(env: NodeJS.ProcessEnv = process.env): string {
  return env.DATABASE_PATH ?? "./data/inventory.db";
}

function loadJwtSecret(env: NodeJS.ProcessEnv): Uint8Array {
  if (!env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required");
  }
  const secret = new TextEncoder().encode(env.JWT_SECRET);
  if (secret.byteLength < MIN_JWT_SECRET_BYTES) {
    throw new Error(`JWT_SECRET must be at least ${MIN_JWT_SECRET_BYTES} bytes`);
  }
  return secret;
}
