"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, Play, ShoppingBag } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { AddToCart } from "@/components/checkout/add-to-cart";
import { LiquidMaterial, LiquidSecondaryAction, glassDisplayClass, glassHostClass } from "@/components/ui/liquid-material";
import { RestockNotificationForm } from "./restock-notification-form";
import { colorKey, mediaForColor, type DetailMedia } from "./product-detail-data";
import { measurementFields, type ProductSizeChart } from "@/schemas/product-size-chart";
import styles from "./product-detail.module.css";
import { useProductGallerySwipe } from "./product-gallery-swipe";

type Variant = {
  id: string;
  size: string | null;
  colorName: string | null;
  colorHex: string | null;
  stock: number;
  price: number;
};
type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  variants: Variant[];
};
type Palette = { key: string; label: string; hex: string; inStock: boolean };

function colorPalette(variants: Variant[]): Palette[] {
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

export function ProductDetail({ product, gallery, fallback, signedIn, sizeChart }: {
  product: Product;
  gallery: DetailMedia[];
  fallback: DetailMedia | null;
  signedIn: boolean;
  sizeChart: ProductSizeChart | null;
}) {
  const first = product.variants.find((variant) => variant.stock > 0) ?? product.variants[0];
  const [activeColor, setActiveColor] = useState(colorKey(first?.colorName ?? null));
  const [hoverColor, setHoverColor] = useState<string | null>(null);
  const [variantId, setVariantId] = useState(first?.id ?? "");
  const [selectedMedia, setSelectedMedia] = useState<string | null>(null);
  const [playedMedia, setPlayedMedia] = useState<string | null>(null);
  const [barHeight, setBarHeight] = useState(0);
  const [sizeOpen, setSizeOpen] = useState(false);
  const sizeDialog = useRef<HTMLDialogElement>(null);
  const swipeLayer = useRef<HTMLDivElement>(null);
  const purchaseBar = useRef<HTMLDivElement>(null);
  const dialogTitle = useId();

  useEffect(() => {
    const bar = purchaseBar.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => setBarHeight(Math.ceil(bar.getBoundingClientRect().height)));
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  const colors = colorPalette(product.variants);
  const sizes = product.variants.filter((variant) => colorKey(variant.colorName) === activeColor);
  const selected = sizes.find((variant) => variant.id === variantId) ?? sizes[0];
  const displayColor = hoverColor ?? activeColor;
  const previewing = displayColor !== activeColor;
  const previewLabel = colors.find(({ key }) => key === displayColor)?.label;
  const matchingMedia = colors.some((color) => color.key)
    ? mediaForColor(gallery, displayColor, fallback)
    : gallery.length ? gallery : fallback ? [fallback] : [];
  const showingAnotherColor = matchingMedia.length === 0 && gallery.length > 0;
  const visibleMedia = showingAnotherColor ? gallery : matchingMedia;
  const media = visibleMedia.find((asset) => asset.id === selectedMedia) ?? visibleMedia[0];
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
  const price = selected?.price ?? product.price;
  const available = product.variants.length ? Boolean(selected && selected.stock > 0) : product.stock > 0;
  const tint = colors.find(({ key }) => key === displayColor)?.hex || "#eeeeec";
  const chartFields = measurementFields.filter((field) => sizeChart?.rows.some((row) => row[field] !== null));
  const publishedSizes = [...new Set(product.variants.flatMap(({ size }) => size ? [size] : []))];

  function chooseColor(key: string) {
    const options = product.variants.filter((variant) => colorKey(variant.colorName) === key);
    const preferred = options.find((variant) => variant.size === selected?.size && variant.stock > 0) ??
      options.find((variant) => variant.stock > 0) ?? options.find((variant) => variant.size === selected?.size) ?? options[0];
    setActiveColor(key);
    setHoverColor(null);
    setVariantId(preferred?.id ?? "");
    setSelectedMedia(null);
    setPlayedMedia(null);
  }

  return (
    <article className={styles.detail} style={{ "--pdp-color": tint, "--pdp-bar-height": barHeight ? `${barHeight}px` : undefined } as CSSProperties}>
      <section className={styles.gallery} aria-label="Product media">
        {showingAnotherColor && <p className={styles.galleryNotice} role="status">No photos for this color yet. Showing other colorways.</p>}
        <div className={styles.stage} data-swipe-enabled={canSwipe ? "true" : undefined}
          onPointerDown={swipe.onPointerDown} onPointerMove={swipe.onPointerMove} onPointerUp={swipe.onPointerUp}
          onPointerCancel={swipe.onPointerCancel} onLostPointerCapture={swipe.onLostPointerCapture} onPointerLeave={swipe.onPointerLeave}
          onDragStart={(event) => { if (canSwipe) event.preventDefault(); }}>
          <div className={styles.swipeLayer} ref={swipeLayer}>
          {!media ? (
            <div className={styles.placeholder}><ShoppingBag aria-hidden="true" size={48} strokeWidth={1} />
              <p>No published photos for this product yet.</p></div>
          ) : media.media_type === "video" ? (
            <video key={`${media.id}:${media.id === playedMedia}`} className={styles.stageAsset} src={media.url}
              poster={media.thumbnail_url ?? undefined} controls muted playsInline
              autoPlay={media.id === playedMedia} preload="metadata"
              aria-label={media.alt_text || `${product.name} product video`} />
          ) : media.media_type === "gif" ? (
            media.id === playedMedia ?
              <>
                <Image fill unoptimized sizes="(max-width: 767px) 100vw, 58vw" className={styles.stageAsset}
                  src={media.url} alt={media.alt_text ?? product.name} />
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
            <Image fill unoptimized sizes="(max-width: 767px) 100vw, 58vw" className={styles.stageAsset}
              src={media.url} alt={media.alt_text ?? product.name}
              loading={selectedMedia ? undefined : "eager"} fetchPriority={selectedMedia ? undefined : "high"} />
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
        {visibleMedia.length > 1 && <p className="sr-only" role="status">View {activeMediaIndex + 1} of {visibleMedia.length}</p>}
        {visibleMedia.length > 0 && (
          <div className={styles.rail} role="group" aria-label="Choose a product view">
            {visibleMedia.map((asset, index) => {
              const thumbnail = asset.media_type === "image" ? asset.thumbnail_url ?? asset.url : asset.thumbnail_url;
              return (
                <button key={asset.id} type="button" className={styles.thumbnail} aria-pressed={media?.id === asset.id}
                  aria-label={`View ${asset.media_type === "gif" ? "animation" : asset.media_type} ${index + 1}${asset.alt_text ? `: ${asset.alt_text}` : ""}`}
                  onClick={() => { setSelectedMedia(asset.id); setPlayedMedia(asset.media_type === "image" ? null : asset.id); }}>
                  {thumbnail && !/\.gif$/i.test(thumbnail) && <Image fill unoptimized className={styles.thumbnailImage}
                    sizes="80px" alt="" src={thumbnail} />}
                  {asset.media_type !== "image" && <span className={styles.thumbnailMotion}><Play aria-hidden="true" size={14} /></span>}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className={styles.info}>
        <p className="eyebrow">Garieva Prince</p>
        {colors.length > 0 && <fieldset className={styles.colors}>
          <legend>Colorway</legend>
          {colors.map((color) => (
            <button type="button" key={color.key} aria-pressed={color.key === activeColor}
              aria-label={color.inStock ? color.label : `Preview ${color.label}, sold out`}
              onMouseEnter={() => setHoverColor(color.key)} onMouseLeave={() => setHoverColor(null)}
              onFocus={() => setHoverColor(color.key)} onBlur={() => setHoverColor(null)}
              onClick={() => chooseColor(color.key)}>
              {color.hex && <span aria-hidden="true" className={styles.swatch} style={{ backgroundColor: color.hex }} />}
              {color.label}{!color.inStock && <span className={styles.soldOut}>Sold out</span>}
            </button>
          ))}
        </fieldset>}
        {previewing && <p className={styles.preview} role="status">Previewing {previewLabel}. {colors.find(({ key }) => key === displayColor)?.inStock ? "Select it to shop this color." : "This color is sold out."}</p>}
        <h1 className={glassDisplayClass}>{product.name}</h1>
        <div className={`${styles.purchase} ${glassHostClass}`} ref={purchaseBar} data-gp-glass="purchase" data-product-purchase-bar>
          <LiquidMaterial radius={18} viewport="mobile" />
          <div className={styles.purchaseOptions}>
            <strong aria-label="Price">{price.toLocaleString("en-US")} MMK</strong>
            {sizes.length > 0 && (
              <label className={styles.size}>Size
                <select value={selected?.id ?? ""} onChange={(event) => setVariantId(event.currentTarget.value)}>
                  {sizes.map((variant) => <option key={variant.id} value={variant.id}>
                    {variant.size || "Standard"}{variant.stock <= 0 ? " · Sold out" : ""}
                  </option>)}
                </select>
              </label>
            )}
          </div>
          {available ?
            <AddToCart key={selected?.id ?? "standard"} id={product.id} name={product.name} stock={product.stock}
              price={product.price} variants={selected ? [selected] : []} compact /> :
            <RestockNotificationForm key={selected?.id ?? "standard"} productId={product.id}
              productStock={product.stock} variants={selected ? [selected] : []} signedIn={signedIn} compact />
          }
        </div>
        {colors.some((color) => color.key === activeColor && !color.inStock) &&
          <p className={styles.preview}>This colorway is sold out. You can preview it or request a restock notification.</p>}
        <section className={styles.accordion} aria-label="Product information">
          <details open>
            <summary>Details</summary>
            <p>{product.description || "Product details are not listed yet."}</p>
          </details>
          <details>
            <summary>Size &amp; Fit</summary>
            <p>{sizeChart?.rows.length ? "Use the garment measurements to compare sizes." : "Fit notes are not listed for this piece."}</p>
            <LiquidSecondaryAction>
              <button type="button" onClick={() => { sizeDialog.current?.showModal(); setSizeOpen(true); }}>Size guide</button>
            </LiquidSecondaryAction>
          </details>
          <details>
            <summary>Material &amp; Care</summary>
            <p>Fabric details are not listed for this piece. Follow the instructions on its care label.</p>
          </details>
          <details>
            <summary>Shipping &amp; Returns</summary>
            <p>Doorstep delivery. Delivery fees are payable when the order arrives.</p>
            <p>For return questions, <a className="text-link" href="mailto:support@garievaprince.com">contact support</a> before ordering.</p>
          </details>
        </section>
      </div>

      <dialog ref={sizeDialog} className={`${styles.dialog} ${glassHostClass}`} data-gp-glass="panel" aria-labelledby={dialogTitle} onClose={() => setSizeOpen(false)}>
        <LiquidMaterial show={sizeOpen} radius={12} />
        <h2 id={dialogTitle}>Size guide</h2>
        {sizeChart?.rows.length ? <table>
          <caption>Garment measurements ({sizeChart.unit})</caption>
          <thead><tr><th scope="col">Size</th>{chartFields.map((field) => <th key={field} scope="col" style={{ textTransform: "capitalize" }}>{field}</th>)}</tr></thead>
          <tbody>{sizeChart.rows.map((row) => <tr key={row.size}>
            <th scope="row">{row.size}</th>
            {chartFields.map((field) => <td key={field}>{row[field] ?? "—"}</td>)}
          </tr>)}</tbody>
        </table> : <p>{publishedSizes.length
          ? `Garment measurements are not listed. Available size labels: ${publishedSizes.join(", ")}.`
          : "No size labels or garment measurements are listed for this piece."}</p>}
        <p><a className="text-link" href="mailto:support@garievaprince.com">Ask support about fit</a></p>
        <form method="dialog"><button type="submit" autoFocus className="outline-button">Close</button></form>
      </dialog>
    </article>
  );
}
