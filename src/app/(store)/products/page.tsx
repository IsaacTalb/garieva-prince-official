import { Suspense } from "react";
import type { Metadata } from "next";
import Form from "next/form";
import { PageIntro } from "@/components/shared/page-intro";
import { PublishedProducts, ProductShowcaseLoading } from "@/components/storefront/product-showcase";
import { BrandSignoff } from "@/components/storefront/brand-signoff";
import { Search } from "lucide-react";

export const metadata: Metadata = { title: "The wardrobe" };
export const dynamic = "force-dynamic";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ search?: string | string[] }> }) {
  const params = await searchParams;
  const search = typeof params.search === "string" ? params.search.trim().slice(0, 120) : "";
  return <><PageIntro eyebrow="Garieva Prince" title={search ? "Search results" : "Shop all"}><Form action="/products" className="search-form catalog-search"><Search size={18} /><input name="search" aria-label="Search products" defaultValue={search} placeholder="Search products…" maxLength={120} /><button className="icon-button" aria-label="Submit product search"><Search size={18} /></button></Form></PageIntro><section className="home-showcase" aria-label="Catalog"><Suspense key={search} fallback={<ProductShowcaseLoading />}><PublishedProducts search={search} /></Suspense><BrandSignoff /></section></>;
}
