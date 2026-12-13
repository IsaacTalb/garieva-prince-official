import AdminSectionPage from "../[section]/page";
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AdminSectionPage searchParams={searchParams} params={Promise.resolve({ section: "categories" })} />;
}
