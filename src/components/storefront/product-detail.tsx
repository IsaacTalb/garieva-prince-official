"use client";

import Image from "next/image";
import Link from "next/link";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Play, Plus, ShoppingBag } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AddToCart } from "@/components/checkout/add-to-cart";
import { LiquidMaterial, glassDisplayClass, glassHostClass } from "@/components/ui/liquid-material";
import { RestockNotificationForm } from "./restock-notification-form";
import { carryChosenSize, colorKey, colorwayOffer, garmentViewAssets, matchingGarmentView, mediaForColor, requiresColorSpecificMedia, selectedPurchaseVariant, sizesForColor, type DetailMedia, type DetailVariant } from "./product-detail-data";
import { measurementFields, type ProductSizeChart } from "@/schemas/product-size-chart";
import styles from "./product-detail.module.css";
import { ProductSheet } from "./product-sheet";
import { useProductGallerySwipe } from "./product-gallery-swipe";

type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  variants: DetailVariant[];
};
type Palette = { key: string; label: string; hex: string; inStock: boolean };

function colorPalette(variants: DetailVariant[]): Palette[] {
  const groups = new Map<string, Palette>();
  for (const variant of variants) {
    const key = colorKey(variant.colorName);
    const hex = variant.colorHex && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(variant.colorHex)
      ? variant.colorHex : "";
    const group = groups.get(key);
    groups.set(key, {
      key, label: group?.label ?? (variant.colorName?.trim() || "Standard"),
      hex: group?.hex || hex, inStock: Boolean(group?.inStock || variant.stock > 0),
    });
  }
  return [...groups.values()];
}

export type RelatedPiece = { id: string; slug: string; name: string; image_url: string; image_alt: string | null };
type OpenPanel = "color" | "size" | "info" | "fit" | "related" | "notify";
const titles = { color: "Choose a color", size: "Choose a size", info: "Product information", fit: "Size guide", related: "More from Garieva Prince", notify: "Restock alert" } as const;
const priceText = (value: number) => `${value.toLocaleString("en-US")} MMK`;

export function ProductDetail({ product, gallery, fallback, signedIn, sizeChart, related = [] }: {
  product: Product;
  gallery: DetailMedia[];
  fallback: DetailMedia | null;
  signedIn: boolean;
  sizeChart: ProductSizeChart | null;
  related?: RelatedPiece[];
}) {
  const first = product.variants.find((variant) => variant.stock > 0) ?? product.variants[0];
  const [activeColor, setActiveColor] = useState(colorKey(first?.colorName ?? null));
  const [variantId, setVariantId] = useState("");
  const [selectedMedia, setSelectedMedia] = useState<string | null>(null);
  const [playedMedia, setPlayedMedia] = useState<string | null>(null);
  const [panel, setPanel] = useState<OpenPanel | null>(null);
  const [failedMedia, setFailedMedia] = useState<string[]>([]);
  const rail = useRef<HTMLDivElement>(null);
  const swipeLayer = useRef<HTMLDivElement>(null);

  const colors = colorPalette(product.variants);
  const sizes = sizesForColor(product.variants, activeColor);
  const selected = selectedPurchaseVariant(sizes, variantId);
  const activePalette = colors.find(({ key }) => key === activeColor);
  const exactOnly = requiresColorSpecificMedia(product.variants);
  function galleryFor(key: string) {
    const items = colors.some((color) => color.key)
      ? mediaForColor(gallery, key, fallback, { exactOnly })
      : gallery.length ? gallery : fallback ? [fallback] : [];
    return items.filter((asset) => !failedMedia.includes(asset.id));
  }
  function markFailed(id: string) {
    setFailedMedia((ids) => ids.includes(id) ? ids : [...ids, id]);
  }
  const visibleMedia = galleryFor(activeColor);
  const media = visibleMedia.find((asset) => asset.id === selectedMedia) ?? matchingGarmentView(visibleMedia, null);
  const sideAssets = garmentViewAssets(visibleMedia);
  const canChooseSide = Boolean(sideAssets.front && sideAssets.back);
  const currentSide = !media ? null : media === sideAssets.front ? "front" : media === sideAssets.back ? "back" : null;
  const stagedPhotos = canChooseSide && currentSide ? [sideAssets.front!, sideAssets.back!] : media ? [media] : [];
  useEffect(() => {
    const track = rail.current;
    const target = track?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (track && target) track.scrollLeft = target.offsetLeft - (track.clientWidth - target.offsetWidth) / 2;
  }, [media?.id]);
  const activeMediaIndex = media ? visibleMedia.indexOf(media) : -1;
  const canSwipe = visibleMedia.length > 1 && media?.media_type !== "video";
  function stepMedia(step: -1 | 1) {
    const asset = visibleMedia[activeMediaIndex + step];
    if (!asset) return false;
    setSelectedMedia(asset.id);
    setPlayedMedia(null);
    return true;
  }
  const swipe = useProductGallerySwipe({ enabled: canSwipe, onStep: stepMedia, layer: swipeLayer });
  const offer = colorwayOffer(sizes, product.price, selected);
  const available = product.variants.length ? Boolean(selected && selected.stock > 0) : product.stock > 0;
  const tint = activePalette?.hex || "#c7c5c1";
  const needsSize = sizes.length > 0 && !selected;
  const hasSizeControl = sizes.length > 1 || sizes.some((variant) => Boolean(variant.size));
  const chartFields = measurementFields.filter((field) => sizeChart?.rows.some((row) => row[field] !== null));
  const publishedSizes = [...new Set(sizes.flatMap(({ size }) => size ? [size] : []))];

  function chooseColor(key: string) {
    if (key !== activeColor) {
      const sameSize = carryChosenSize(product.variants, key, selected);
      setActiveColor(key);
      setVariantId(sameSize?.id ?? "");
      setSelectedMedia(matchingGarmentView(galleryFor(key), currentSide)?.id ?? null);
      setPlayedMedia(null);
    }
    setPanel(null);
  }

  function selectMedia(asset: DetailMedia) {
    setSelectedMedia(asset.id);
    setPlayedMedia(asset.media_type === "image" ? null : asset.id);
  }

  return (
    <article className={styles.detail} style={{ "--pdp-color": tint } as CSSProperties}>
      <section className={styles.gallery} aria-label="Product media"
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLVideoElement) return;
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          stepMedia(event.key === "ArrowLeft" ? -1 : 1);
        }}>
        <div className={styles.stage} data-swipe-enabled={canSwipe ? "true" : undefined}
          onPointerDown={swipe.onPointerDown} onPointerMove={swipe.onPointerMove} onPointerUp={swipe.onPointerUp}
          onPointerCancel={swipe.onPointerCancel} onLostPointerCapture={swipe.onLostPointerCapture} onPointerLeave={swipe.onPointerLeave}
          onDragStart={(event) => { if (canSwipe) event.preventDefault(); }}>
          <div className={styles.swipeLayer} ref={swipeLayer}>
          {!media ? (
            <div className={styles.placeholder}><ShoppingBag aria-hidden="true" size={48} strokeWidth={1} />
              <p role="status">{activePalette && activeColor ? `No published photos for ${activePalette.label} yet.` : "No published photos for this product yet."}</p></div>
          ) : media.media_type === "video" ? (
            <video key={`${media.id}:${media.id === playedMedia}`} className={styles.stageAsset} src={media.url}
              poster={media.thumbnail_url ?? undefined} controls muted playsInline onError={() => markFailed(media.id)}
              autoPlay={media.id === playedMedia} preload="metadata"
              aria-label={media.alt_text || `${product.name} product video`} />
          ) : media.media_type === "gif" ? (
            media.id === playedMedia ?
              <>
                <Image fill unoptimized sizes="(max-width: 767px) 100vw, 58vw" className={styles.stageAsset}
                  src={media.url} alt={media.alt_text ?? product.name} onError={() => markFailed(media.id)} />
                <button type="button" className={styles.motionButton} onClick={() => setPlayedMedia(null)}>Stop animation</button>
              </> :
              <>
                {media.thumbnail_url && !/\.gif$/i.test(media.thumbnail_url) && <Image fill unoptimized sizes="(max-width: 767px) 100vw, 58vw"
                  className={styles.stageAsset} src={media.thumbnail_url} alt={media.alt_text ?? product.name} />}
                <button type="button" className={styles.motionButton} onClick={() => setPlayedMedia(media.id)}>
                  <Play size={16} aria-hidden="true" /> Play animation
                </button>
              </>
          ) : (
            stagedPhotos.map((asset) => (
              <Image key={asset.id} fill unoptimized sizes="(max-width: 767px) 100vw, 58vw"
                className={`${styles.stageAsset} ${styles.still}`} src={asset.url}
                alt={asset === media ? asset.alt_text || product.name : ""} aria-hidden={asset !== media}
                loading="eager" fetchPriority={asset === media ? "high" : "low"}
                onError={() => markFailed(asset.id)} />
            ))
          )}
          </div>
          {visibleMedia.length > 1 && (
            <div className={styles.galleryArrows} role="group" aria-label="Browse product media">
              <button type="button" aria-label="Previous product view" aria-disabled={activeMediaIndex <= 0}
                onClick={() => stepMedia(-1)}><ChevronLeft aria-hidden="true" size={22} /></button>
              <button type="button" aria-label="Next product view" aria-disabled={activeMediaIndex >= visibleMedia.length - 1}
                onClick={() => stepMedia(1)}><ChevronRight aria-hidden="true" size={22} /></button>
            </div>
          )}
        </div>
        {visibleMedia.length > 1 && <p className="sr-only" role="status">View {activeMediaIndex + 1} of {visibleMedia.length}{currentSide ? `, ${currentSide}` : ""}</p>}
        {visibleMedia.length > 1 && (
          <div className={styles.galleryToolbar}>
            {canChooseSide && (
              <div className={`${styles.viewSwitch} ${glassHostClass}`} data-gp-glass="light" role="group" aria-label="Garment view">
                <LiquidMaterial tone="ice" radius={24} show={!panel} />
                {(["front", "back"] as const).map((side) => (
                  <button key={side} type="button" aria-pressed={currentSide === side}
                    onClick={() => { const asset = sideAssets[side]; if (asset) selectMedia(asset); }}>
                    {side === "front" ? "Front" : "Back"}
                  </button>
                ))}
              </div>
            )}
            <div ref={rail} className={styles.rail} role="group" aria-label="Choose a product view">
            {visibleMedia.map((asset, index) => (
              <button key={asset.id} type="button" className={styles.pager} aria-pressed={media?.id === asset.id}
                aria-label={`View ${index + 1} of ${visibleMedia.length}${asset.media_type === "image" ? "" : `, ${asset.media_type === "gif" ? "animation" : "video"}`}${asset.alt_text ? `: ${asset.alt_text}` : ""}`}
                onClick={() => selectMedia(asset)}>
                {asset.media_type === "image" ? (
                  <Image unoptimized width={36} height={36} src={asset.thumbnail_url || asset.url} alt="" />
                ) : <Play size={13} aria-hidden="true" fill="currentColor" />}
              </button>
            ))}
            </div>
          </div>
        )}
      </section>

      <div className={styles.info}>
        <section className={`${styles.purchase} ${glassHostClass}`} aria-label="Product options"
          data-gp-glass="light" data-product-purchase-bar data-sheet-open={panel !== null || undefined}>
          <LiquidMaterial tone="ice" radius={26} show={!panel} />
          <div className={styles.purchaseHeading}>
            <h1 className={glassDisplayClass}>{product.name}</h1>
            <strong className={styles.price} aria-live="polite" aria-atomic="true">
              {offer.from && <span>From </span>}{priceText(offer.price)}
            </strong>
          </div>

          <div className={styles.purchaseOptions}>
            {activePalette && (activePalette.key || colors.length > 1) && (
              <button type="button" className={styles.optionControl} aria-haspopup="dialog" aria-label={`Choose color: ${activePalette.label}`} onClick={() => setPanel("color")}>
                <span aria-hidden="true" className={styles.swatch} style={{ backgroundColor: activePalette.hex || "#dedbd6" }} />
                <span><strong>{activePalette.label}</strong></span>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
            )}
            {hasSizeControl && (
              <button type="button" className={styles.optionControl} aria-haspopup="dialog" aria-label={selected?.size ? `Choose a size: ${selected.size}` : "Choose a size"} onClick={() => setPanel("size")}>
                <span><strong>{selected?.size ? (selected.stock ? selected.size : "Sold out") : "Choose a size"}</strong></span>
              </button>
            )}
            <button type="button" className={`${styles.optionControl} ${styles.infoControl}`} aria-haspopup="dialog" onClick={() => setPanel("info")}>Info</button>
          </div>

          {hasSizeControl && (
            <div className={styles.sizeRun} key={activeColor} role="group" aria-label={`Sizes for ${activePalette?.label ?? product.name}`}>
              {sizes.map((variant) => (
                <button key={variant.id} type="button" aria-pressed={selected?.id === variant.id}
                  data-sold-out={!variant.stock || undefined} onClick={() => setVariantId(variant.id)}>
                  <span>{variant.size || "Standard"}</span>
                  {!variant.stock && <small>Sold out</small>}
                </button>
              ))}
            </div>
          )}

          <div className={styles.purchaseAction}>
            {needsSize ? <button type="button" className="primary-link" aria-haspopup="dialog" aria-label="Add to Bag: choose a size first" onClick={() => setPanel("size")}>Add to Bag</button>
              : available ? <AddToCart key={selected?.id ?? "standard"} id={product.id} name={product.name}
                stock={product.stock} price={product.price} variants={selected ? [selected] : []} compact />
                : <button type="button" className="primary-link" aria-haspopup="dialog" onClick={() => setPanel("notify")}>Notify me</button>}
          </div>
        </section>

        <button type="button" className={`${styles.related} ${glassHostClass}`}
          data-gp-glass="light" data-sheet-open={panel !== null || undefined}
          aria-haspopup="dialog" onClick={() => setPanel("related")}>
          <LiquidMaterial tone="ice" radius={24} show={!panel} />
          <span>More from Garieva Prince</span><Plus size={19} aria-hidden="true" />
        </button>
      </div>

      <ProductSheet open={panel !== null} title={panel ? titles[panel] : "Product options"} hideTitle={panel === "related" && related.length > 0} onClose={() => setPanel(null)}>
        {panel === "related" && (related.length ? (
          <ul className={styles.relatedGrid} aria-label="More products">
            {related.map((piece) => <li key={piece.id}>
              <Link href={`/products/${piece.slug}`} aria-label={`View ${piece.name}`}>
                <Image unoptimized width={224} height={224} src={piece.image_url}
                  alt={piece.image_alt ?? piece.name} />
              </Link>
            </li>)}
          </ul>
        ) : <p className={styles.sheetHint}>No more product photos are published yet.</p>)}

        {panel === "notify" && <div className={styles.purchaseAction}>
          <p>{[activePalette?.key ? activePalette.label : "", selected?.size].filter(Boolean).join(" · ") || product.name}</p>
          <RestockNotificationForm key={selected?.id ?? "standard"} productId={product.id}
            productStock={product.stock} variants={selected ? [selected] : []} signedIn={signedIn} compact />
        </div>}

        {panel === "color" && <ul className={styles.sheetOptions} aria-label="Colorways">
          {colors.map((color) => <li key={color.key}>
            <button type="button" aria-pressed={color.key === activeColor} onClick={() => chooseColor(color.key)}>
              <span className={styles.swatch} style={{ backgroundColor: color.hex || "#dedbd6" }} aria-hidden="true" />
              <strong>{color.label}</strong>{!color.inStock && <small>Sold out</small>}
              {color.key === activeColor && <Check size={18} aria-hidden="true" />}
            </button>
          </li>)}
        </ul>}

        {panel === "size" && <>
          <p className={styles.sheetHint}>{activePalette?.label ? `Sizes for ${activePalette.label}` : "Available sizes"}</p>
          <ul className={styles.sheetOptions} aria-label="Sizes">
            {sizes.map((variant) => <li key={variant.id}>
              <button type="button" aria-pressed={selected?.id === variant.id}
                onClick={() => { setVariantId(variant.id); setPanel(null); }}>
                <strong>{variant.size || "Standard"}</strong>
                <small>{priceText(variant.price)}<br />{variant.stock > 0 ? `${variant.stock.toLocaleString("en-US")} in stock` : "Sold out · Notify me"}</small>
                {selected?.id === variant.id && <Check size={18} aria-hidden="true" />}
              </button>
            </li>)}
          </ul>
          <button type="button" className={styles.textControl} onClick={() => setPanel("fit")}>View sizing info</button>
        </>}

        {panel === "info" && <div className={styles.sheetCopy}>
          <section><h3>{product.name}</h3><p>{product.description || "Product details are not listed yet."}</p></section>
          <section><h3>Size &amp; Fit</h3>
            <p>{sizeChart?.rows.length ? "Compare the garment measurements to a piece you already wear." : "Garment measurements are not listed for this piece."}</p>
            <button type="button" className={styles.textControl} onClick={() => setPanel("fit")}>View sizing info</button>
          </section>
          <section><h3>Material &amp; Care</h3><p>Follow the instructions on the garment’s care label.</p></section>
          <section><h3>Shipping &amp; Returns</h3><p>Doorstep delivery. Delivery fees are payable when the order arrives.</p>
            <p>For return questions, <a className="text-link" href="mailto:support@garievaprince.com">contact support</a> before ordering.</p>
          </section>
        </div>}

        {panel === "fit" && <div className={styles.sheetCopy}>
          {sizeChart?.rows.length ? <div className={styles.chart}>
            <table>
              <caption>Garment measurements ({sizeChart.unit})</caption>
              <thead><tr><th scope="col">Size</th>{chartFields.map((field) => <th key={field} scope="col">{field}</th>)}</tr></thead>
              <tbody>{sizeChart.rows.map((row) => <tr key={row.size}>
                <th scope="row">{row.size}</th>{chartFields.map((field) => <td key={field}>{row[field] ?? "—"}</td>)}
              </tr>)}</tbody>
            </table>
          </div> : <p>{publishedSizes.length
            ? `Garment measurements are not listed. Size labels for this option: ${publishedSizes.join(", ")}.`
            : "No garment measurements are listed for this piece."}</p>}
          <p><a className="text-link" href="mailto:support@garievaprince.com">Ask support about fit</a></p>
          <button type="button" className={styles.textControl} onClick={() => setPanel("info")}>Back to product information</button>
        </div>}
      </ProductSheet>
    </article>
  );
}
