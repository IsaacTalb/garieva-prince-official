import { z } from "zod";

const activityId = z.string().trim().min(1).max(128);

export const activityLogActionSchema = z.enum(["created", "updated", "deleted"]);

export const createActivityLogSchema = z.object({
  admin_user_id: activityId,
  action: activityLogActionSchema,
  entity_type: z.string().trim().min(1).max(80),
  entity_id: z.string().trim().min(1).max(511),
  summary: z.string().trim().min(1).max(500),
}).strict();

export const activityLogListSchema = z.object({
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
}).strict();

export type CreateActivityLogInput = z.input<typeof createActivityLogSchema>;
