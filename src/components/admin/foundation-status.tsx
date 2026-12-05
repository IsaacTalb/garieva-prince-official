import Link from "next/link";

export function FoundationStatus() {
  return (
    <section className="content-card">
      <h2>Store operations</h2>
      <p>Review orders, monitor ownership transfers, and publish the homepage cover.</p>
      <div className="form-actions">
        <Link className="outline-button" href="/admin/orders">Orders</Link>
        <Link className="outline-button" href="/admin/transfers">Ownership transfers</Link>
        <Link className="outline-button" href="/admin/settings">Website settings</Link>
      </div>
    </section>
  );
}
