import type { Db } from "./db/client";
import { auditLog } from "./db/schema";

type Tx = Pick<Db, "insert">;

/** Records a moderation action. `actorId` null means the system (e.g. ADMINS bootstrap). */
export async function logAction(
  db: Tx,
  actorId: number | null,
  action: string,
  entity: { type: string; id: number | null },
  before: unknown,
  after: unknown,
) {
  await db.insert(auditLog).values({
    userId: actorId,
    action,
    entityType: entity.type,
    entityId: entity.id,
    before: before === undefined ? null : JSON.stringify(before),
    after: after === undefined ? null : JSON.stringify(after),
  });
}
