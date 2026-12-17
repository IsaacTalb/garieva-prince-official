export const garmentViews = ["front", "back", "detail"] as const;
export type PhotoView = typeof garmentViews[number];
export type GarmentView = Exclude<PhotoView, "detail">;

/** Saved designations win, even when a detail description begins with “Front:”. */
export function garmentView(asset: {
  media_type: string;
  garment_view?: PhotoView | null;
  alt_text?: string | null;
}): GarmentView | null {
  if (asset.media_type !== "image" || asset.garment_view === "detail") return null;
  if (asset.garment_view) return asset.garment_view;
  const side = /^(front|back)(?:\s+view)?(?:\s*[:–—-]|\s*$)/i.exec(asset.alt_text?.trim() ?? "")?.[1];
  return side ? side.toLowerCase() as GarmentView : null;
}
