import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function RestockUnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; done?: string }>;
}) {
  const { token, done } = await searchParams;

  return (
    <section className="page-content">
      <div className="content-card">
        <p className="eyebrow">Garieva Prince</p>
        <h1>Restock notifications</h1>
        {done === "1" ? (
          <>
            <p>Your restock notification has been cancelled.</p>
            <Link className="text-link" href="/products">Return to the shop</Link>
          </>
        ) : token && token.length <= 256 ? (
          <>
            <p>Would you like to stop receiving this restock notification?</p>
            <form action="/api/restock/unsubscribe" method="post">
              <input type="hidden" name="token" value={token} />
              <button className="primary-link" type="submit">
                Unsubscribe
              </button>
            </form>
          </>
        ) : (
          <p>This unsubscribe link is invalid.</p>
        )}
      </div>
    </section>
  );
}
