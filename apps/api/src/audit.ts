import type { Db } from "./db/client";
import { auditLog } from "./db/schema";

type Tx = Pick<Db, "insert">;

type Entry = { action: string; entity: { type: string; id: number | null }; before: unknown; after: unknown };

const row = (actorId: number | null, e: Entry) => ({
  userId: actorId,
  action: e.action,
  entityType: e.entity.type,
  entityId: e.entity.id,
  before: e.before === undefined ? null : JSON.stringify(e.before),
  after: e.after === undefined ? null : JSON.stringify(e.after),
});

/**
 * Records many moderation actions in one statement. On Workers every statement is a request to the
 * database, and one API request may make only 50 of them, so bulk changes log this way.
 */
export async function logActions(db: Tx, actorId: number | null, entries: Entry[]) {
  // 100 rows × 7 values each stays far below SQLite's limit on values per statement.
  for (let i = 0; i < entries.length; i += 100) await db.insert(auditLog).values(entries.slice(i, i + 100).map((e) => row(actorId, e)));
}

/** Records a moderation action. `actorId` null means the system (e.g. ADMINS bootstrap). */
export async function logAction(
  db: Tx,
  actorId: number | null,
  action: string,
  entity: { type: string; id: number | null },
  before: unknown,
  after: unknown,
) {
  await db.insert(auditLog).values(row(actorId, { action, entity, before, after }));
}
