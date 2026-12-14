import "server-only";
import {
  createHomepageContentSchema,
  homepageContentReorderSchema,
  updateHomepageContentSchema,
  type CreateHomepageContentInput,
  type HomepageContentMediaType,
  type HomepageContentSection,
  type HomepageContentTheme,
  type UpdateHomepageContentInput,
} from "@/schemas/homepage-content";
import { getDatabase } from "./client";

export type HomepageContent = {
  id: string;
  section: HomepageContentSection;
  headline: string | null;
  subheadline: string | null;
  media_type: HomepageContentMediaType | null;
  media_url: string | null;
  cta_label: string | null;
  cta_href: string | null;
  theme: HomepageContentTheme;
  text_alignment: "left" | "center" | "right";
  background_color: string | null;
  text_color: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

type HomepageContentRow = Omit<HomepageContent, "is_active"> & { is_active: 0 | 1 };

function mapRow(row: HomepageContentRow): HomepageContent {
  return { ...row, text_alignment: row.text_alignment ?? "left", background_color: row.background_color ?? null,
    text_color: row.text_color ?? null, is_active: row.is_active === 1 };
}

export async function getHomepageContentById(id: string): Promise<HomepageContent | null> {
  const db = getDatabase();
  const [row] = await db`SELECT * FROM homepage_content WHERE id = ${id}`;
  return row ? mapRow(row) : null;
}

export async function listHomepageContent(section?: HomepageContentSection): Promise<HomepageContent[]> {
  const db = getDatabase();
  const rows = section
    ? await db`SELECT * FROM homepage_content WHERE section = ${section} ORDER BY sort_order ASC, id ASC`
    : await db`SELECT * FROM homepage_content ORDER BY sort_order ASC, id ASC`;
  return rows.map(mapRow);
}

/** The storefront must fetch this per request so scheduled transitions are accurate. */
export async function listActiveHomepageContent(asOf = new Date()): Promise<HomepageContent[]> {
  const now = asOf.toISOString();
  const db = getDatabase();
  const rows = await db`
    SELECT * FROM homepage_content
    WHERE is_active = 1
      AND (starts_at IS NULL OR julianday(starts_at) <= julianday(${now}))
      AND (ends_at IS NULL OR julianday(ends_at) >= julianday(${now}))
    ORDER BY sort_order ASC, id ASC
  `;
  return rows.map(mapRow);
}

function normalizeDate(value?: string | null) {
  return value ? new Date(value).toISOString() : null;
}

/** Mutations are invoked only after the caller authorizes the admin action. */
export async function createHomepageContent(data: CreateHomepageContentInput): Promise<HomepageContent> {
  const values = createHomepageContentSchema.parse(data);
  const id = crypto.randomUUID();
  const db = getDatabase();
  const [row] = await db`
    INSERT INTO homepage_content (
      id, section, headline, subheadline, media_type, media_url, cta_label, cta_href,
      theme, starts_at, ends_at, is_active, sort_order, text_alignment, background_color, text_color
    ) VALUES (
      ${id}, ${values.section}, ${values.headline ?? null}, ${values.subheadline ?? null},
      ${values.media_type ?? null}, ${values.media_url ?? null}, ${values.cta_label ?? null},
      ${values.cta_href ?? null}, ${values.theme}, ${normalizeDate(values.starts_at)},
      ${normalizeDate(values.ends_at)}, ${values.is_active ? 1 : 0}, ${values.sort_order}, ${values.text_alignment},
      ${values.background_color ?? null}, ${values.text_color ?? null}
    ) RETURNING *
  `;
  if (!row) throw new Error("Homepage content was not created.");
  return mapRow(row);
}

export async function updateHomepageContent(id: string, data: UpdateHomepageContentInput): Promise<HomepageContent | null> {
  const values = updateHomepageContentSchema.parse(data);
  if (!Object.values(values).some((value) => value !== undefined)) {
    return getHomepageContentById(id);
  }
  const db = getDatabase();
  const [row] = await db`
    UPDATE homepage_content SET
      section = COALESCE(${values.section ?? null}, section),
      headline = CASE WHEN ${values.headline !== undefined ? 1 : 0} THEN ${values.headline ?? null} ELSE headline END,
      subheadline = CASE WHEN ${values.subheadline !== undefined ? 1 : 0} THEN ${values.subheadline ?? null} ELSE subheadline END,
      media_type = CASE WHEN ${values.media_type !== undefined ? 1 : 0} THEN ${values.media_type ?? null} ELSE media_type END,
      media_url = CASE WHEN ${values.media_url !== undefined ? 1 : 0} THEN ${values.media_url ?? null} ELSE media_url END,
      cta_label = CASE WHEN ${values.cta_label !== undefined ? 1 : 0} THEN ${values.cta_label ?? null} ELSE cta_label END,
      cta_href = CASE WHEN ${values.cta_href !== undefined ? 1 : 0} THEN ${values.cta_href ?? null} ELSE cta_href END,
      theme = COALESCE(${values.theme ?? null}, theme),
      text_alignment = COALESCE(${values.text_alignment ?? null}, text_alignment),
      background_color = CASE WHEN ${values.background_color !== undefined ? 1 : 0} THEN ${values.background_color ?? null} ELSE background_color END,
      text_color = CASE WHEN ${values.text_color !== undefined ? 1 : 0} THEN ${values.text_color ?? null} ELSE text_color END,
      starts_at = CASE WHEN ${values.starts_at !== undefined ? 1 : 0} THEN ${normalizeDate(values.starts_at)} ELSE starts_at END,
      ends_at = CASE WHEN ${values.ends_at !== undefined ? 1 : 0} THEN ${normalizeDate(values.ends_at)} ELSE ends_at END,
      is_active = COALESCE(${values.is_active === undefined ? null : values.is_active ? 1 : 0}, is_active),
      sort_order = COALESCE(${values.sort_order ?? null}, sort_order),
      updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
    WHERE id = ${id}
    RETURNING *
  `;
  return row ? mapRow(row) : null;
}

export async function deleteHomepageContent(id: string): Promise<boolean> {
  const db = getDatabase();
  const [row] = await db`DELETE FROM homepage_content WHERE id = ${id} RETURNING id`;
  return Boolean(row);
}

/** Apply one section's complete order atomically, or return null if the list changed. */
export async function reorderHomepageContent(
  input: Parameters<typeof homepageContentReorderSchema.parse>[0],
): Promise<HomepageContent[] | null> {
  const { section, ids } = homepageContentReorderSchema.parse(input);
  const serialized = JSON.stringify(ids);
  const db = getDatabase();
  const rows = await db`
    WITH requested AS (SELECT CAST(key AS INTEGER) AS position, value AS id FROM json_each(${serialized})),
    consistent AS (
      SELECT 1 WHERE (SELECT COUNT(*) FROM homepage_content WHERE section = ${section}) = ${ids.length}
        AND NOT EXISTS (
          SELECT 1 FROM requested
          WHERE NOT EXISTS (
            SELECT 1 FROM homepage_content WHERE section = ${section} AND homepage_content.id = requested.id
          )
        )
    )
    UPDATE homepage_content SET
      sort_order = (SELECT position FROM requested WHERE requested.id = homepage_content.id),
      updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
    WHERE section = ${section} AND EXISTS (SELECT 1 FROM consistent)
    RETURNING *
  `;
  return rows.length === ids.length ? rows.map(mapRow).sort((a, b) => a.sort_order - b.sort_order) : null;
}
