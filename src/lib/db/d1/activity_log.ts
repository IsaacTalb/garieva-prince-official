import "server-only";
import { getDatabase } from "./client";
import {
  activityLogListSchema,
  createActivityLogSchema,
  type CreateActivityLogInput,
} from "@/schemas/activity-log";

export type AdminActivityLogEntry = CreateActivityLogInput & {
  id: string;
  created_at: string;
};

/** Pass the authenticated caller's user ID. This does not grant admin rights. */
export async function createAdminActivityLog(
  input: CreateActivityLogInput,
): Promise<AdminActivityLogEntry> {
  const entry = createActivityLogSchema.parse(input);
  const db = getDatabase();
  const [row] = await db`
    INSERT INTO admin_activity_log (id, admin_user_id, action, entity_type, entity_id, summary)
    VALUES (${crypto.randomUUID()}, ${entry.admin_user_id}, ${entry.action},
            ${entry.entity_type}, ${entry.entity_id}, ${entry.summary})
    RETURNING *
  `;
  return row as AdminActivityLogEntry;
}

export async function getAdminActivityLogById(id: string): Promise<AdminActivityLogEntry | null> {
  const db = getDatabase();
  const [row] = await db`SELECT * FROM admin_activity_log WHERE id = ${id}`;
  return (row as AdminActivityLogEntry | undefined) ?? null;
}

export async function listAdminActivityLog(
  options: { limit?: number; offset?: number } = {},
): Promise<AdminActivityLogEntry[]> {
  const { limit, offset } = activityLogListSchema.parse(options);
  const db = getDatabase();
  return db`
    SELECT * FROM admin_activity_log
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `;
}

export async function listAdminActivityForEntity(
  entityType: string,
  entityId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<AdminActivityLogEntry[]> {
  const { limit, offset } = activityLogListSchema.parse(options);
  const db = getDatabase();
  return db`
    SELECT * FROM admin_activity_log
    WHERE entity_type = ${entityType} AND entity_id = ${entityId}
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `;
}
