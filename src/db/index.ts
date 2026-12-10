import "server-only";
import { drizzle } from "drizzle-orm/netlify-db";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

type Db = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __koraNetlifyDb?: Db;
};

let cachedDb: Db | undefined;

function createDb(): Db {
  return drizzle({ schema }) as unknown as Db;
}

function getDb(): Db {
  if (process.env.NODE_ENV !== "production" && globalForDb.__koraNetlifyDb) {
    return globalForDb.__koraNetlifyDb;
  }
  if (!cachedDb) {
    cachedDb = createDb();
    if (process.env.NODE_ENV !== "production") {
      globalForDb.__koraNetlifyDb = cachedDb;
    }
  }
  return cachedDb;
}

/**
 * Client Drizzle paresseux : la connexion n'est ouverte qu'à la première
 * requête, jamais à l'import du module. Cela permet à `next build` d'importer
 * les routes API sans disposer de la variable d'environnement de base de
 * données, puis d'utiliser la base gérée Netlify Database à l'exécution.
 */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const instance = getDb() as unknown as Record<string | symbol, unknown>;
    const value = instance[prop];
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
