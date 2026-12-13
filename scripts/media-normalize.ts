// Local validation adapter only. sharp is already installed through Next.js.
// Native libvips is NOT compatible with Cloudflare Workers; never import this into a route.
import sharp from "sharp";
export async function normalizeProductImage(bytes: Uint8Array): Promise<Uint8Array> {
 const image = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning", animated: false });
 const metadata = await image.metadata();
 if (!["jpeg", "png", "webp"].includes(metadata.format ?? "") || (metadata.pages ?? 1) !== 1) throw new Error("Unsupported image");
 // Force decoding/re-encoding, rotate to orientation, strip metadata (default), bound dimensions.
 return image.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
}
