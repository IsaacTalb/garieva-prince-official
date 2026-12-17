import { Suspense } from "react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { FloatingProductGrid, HomeFloatingShowcaseLoading } from "@/components/storefront/home-floating-showcase";
import styles from "@/components/storefront/home-floating-showcase.module.css";
import { CATALOG_PAGE_SIZE, catalogPageHref, catalogPageNumber } from "@/lib/catalog-navigation";
import { getPublishedProducts } from "@/lib/db/d1/catalog";

export const metadata: Metadata = { title: "The wardrobe" };
export const dynamic = "force-dynamic";

async function CatalogProducts({ search, page }: { search: string; page: number }) {
  const results = await getPublishedProducts(search, {
    limit: CATALOG_PAGE_SIZE + 1,
    offset: (page - 1) * CATALOG_PAGE_SIZE,
  });
  const hasNext = results.length > CATALOG_PAGE_SIZE;

  if (!results.length) return (
    <div className={styles.catalogEmpty}>
      <p role="status">{page > 1 ? "There are no more pieces on this page." : search
        ? `No pieces match “${search}”.` : "No products are published yet."}</p>
      {page > 1 ? <Link href={catalogPageHref(search, 1)}>Back to the first page</Link>
        : search ? <Link href="/products">Clear search</Link> : null}
    </div>
  );

  return (
    <>
      <FloatingProductGrid products={results.slice(0, CATALOG_PAGE_SIZE)} label="Products" eagerFirst />
      {(page > 1 || hasNext) && (
        <nav className={styles.catalogPages} aria-label="Catalog pages">
          {page > 1 && <Link href={catalogPageHref(search, page - 1)} rel="prev"><ArrowLeft size={16} aria-hidden="true" /> Previous</Link>}
          {hasNext && <Link href={catalogPageHref(search, page + 1)} rel="next">More pieces <ArrowRight size={16} aria-hidden="true" /></Link>}
        </nav>
      )}
    </>
  );
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ search?: string | string[]; page?: string | string[] }> }) {
  const params = await searchParams;
  const search = typeof params.search === "string" ? params.search.trim().slice(0, 120) : "";
  const page = catalogPageNumber(params.page);

  return (
    <section className={styles.catalog} aria-label="Product catalog">
      <h1 className={styles.visuallyHidden}>Product catalog</h1>
      <Form action="/products" className={`search-form catalog-search ${styles.catalogSearch}`} role="search" aria-label="Product search">
        <input id="catalog-search" key={search} type="search" enterKeyHint="search" name="search" aria-label="Search products" defaultValue={search}
          placeholder="Search products…" maxLength={120} />
        <button type="submit" className="icon-button" aria-label="Submit product search"><Search size={18} aria-hidden="true" /></button>
      </Form>
      <Suspense key={JSON.stringify([search, page])} fallback={<HomeFloatingShowcaseLoading />}>
        <CatalogProducts search={search} page={page} />
      </Suspense>
    </section>
  );
}
