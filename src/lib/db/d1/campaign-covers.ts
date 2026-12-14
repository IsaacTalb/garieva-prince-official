import "server-only";
import { getDatabase } from "./client";
import { campaignCoverSchema, type CampaignCover, type CampaignKind } from "@/schemas/campaign-cover";

export async function getCampaignCover(kind: CampaignKind, id: string): Promise<CampaignCover | null> {
  return (await getCampaignCovers(kind, [id])).get(id) ?? null;
}

export async function getCampaignCovers(kind: CampaignKind, ids: string[]) {
  const result = new Map<string, CampaignCover>();
  if (!ids.length) return result;
  const db = getDatabase();
  const [exists] = await db`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'campaign_covers'`;
  if (!exists) return result;
  const rows = await db`
    SELECT CASE WHEN ${kind} = 'collections' THEN collection_id ELSE drop_id END AS campaign_id,
      media_type, media_url, alt_text, focal_x, focal_y
    FROM campaign_covers
    WHERE (${kind} = 'collections' AND collection_id IN (SELECT value FROM json_each(${JSON.stringify(ids)})))
       OR (${kind} = 'drops' AND drop_id IN (SELECT value FROM json_each(${JSON.stringify(ids)})))
  `;
  for (const { campaign_id, ...values } of rows) {
    const parsed = campaignCoverSchema.safeParse(values);
    if (parsed.success) result.set(String(campaign_id), parsed.data);
  }
  return result;
}

export async function saveCampaignCover(kind: CampaignKind, id: string, input: CampaignCover | null): Promise<boolean> {
  const db = getDatabase();
  const [campaign] = kind === "collections"
    ? await db`SELECT id FROM collections WHERE id = ${id} AND deleted_at IS NULL`
    : await db`SELECT id FROM drops WHERE id = ${id} AND deleted_at IS NULL`;
  if (!campaign) return false;
  const collection = kind === "collections" ? id : null;
  const drop = kind === "drops" ? id : null;
  if (!input) {
    const [deleted] = await db`DELETE FROM campaign_covers WHERE collection_id = ${collection} OR drop_id = ${drop} RETURNING id`;
    return Boolean(deleted);
  }
  const cover = campaignCoverSchema.parse(input);
  const [saved] = await db`
    INSERT INTO campaign_covers (id, collection_id, drop_id, media_type, media_url, alt_text, focal_x, focal_y)
    SELECT ${crypto.randomUUID()}, ${collection}, ${drop}, ${cover.media_type}, ${cover.media_url},
      ${cover.alt_text}, ${cover.focal_x}, ${cover.focal_y}
    WHERE EXISTS (SELECT 1 FROM collections WHERE id = ${collection} AND deleted_at IS NULL)
       OR EXISTS (SELECT 1 FROM drops WHERE id = ${drop} AND deleted_at IS NULL)
    ON CONFLICT DO UPDATE SET media_type=excluded.media_type, media_url=excluded.media_url, alt_text=excluded.alt_text,
      focal_x=excluded.focal_x, focal_y=excluded.focal_y, updated_at=datetime('now')
    RETURNING id
  `;
  return Boolean(saved);
}
