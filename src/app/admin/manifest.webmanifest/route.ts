import type { MetadataRoute } from "next";

// Public install metadata only; the start URL still requires a staff session.
const manifest: MetadataRoute.Manifest = {
  id: "/admin",
  start_url: "/admin",
  scope: "/admin",
  name: "Garieva Prince Operations",
  short_name: "GP Admin",
  description: "Garieva Prince staff workspace for orders and inventory.",
  display: "standalone",
  background_color: "#f8f8f9",
  theme_color: "#ffffff",
  icons: [
    { src: "/admin-app/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/admin-app/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/admin-app/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};

export const dynamic = "force-static";

export function GET() {
  return Response.json(manifest, {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8" },
  });
}
