import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import Link from "next/link";

export const metadata = { title: "Settings" };

export default async function AdminSettingsPage() {
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();

  // Get store settings from database or use defaults
  const db = getDatabase();
  
  {
    // Fetch existing settings
    const settingsRecord = await db`SELECT key, value FROM site_settings WHERE key IN ('store_name', 'currency', 'tax_rate', 'timezone')`;

    // Create a map for quick lookup
    const settingsMap = new Map(
      settingsRecord.map((row) => [row.key, row.value])
    );

    return (
      <>
        <PageIntro eyebrow="Garieva Prince operations" title="Settings">
          <p>Configure store preferences and business operations.</p>
        </PageIntro>
        
        <section className="page-content">
          <div className="settings-container">
            {/* Store Info Section */}
            <section aria-labelledby="store-info-heading" className="settings-section">
              <h2 id="store-info-heading">Store Information</h2>
              
              <form 
                className="settings-form"
                
              >
                <div className="form-group">
                  <label htmlFor="store-name">Store Name</label>
                  <input 
                    id="store-name"
                    type="text" 
                    value={String(settingsMap.get('store_name') || 'Garieva Prince')} 
                    readOnly
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="currency">Currency</label>
                  <select id="currency" disabled>
                    <option value="USD" selected>$</option>
                    <option value="MMK">Myanmar Kyat (MMK)</option>
                    <option value="EUR">Euro (EUR)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="timezone">Timezone</label>
                  <select id="timezone" disabled defaultValue="Asia/Kuala_Lumpur">
                    <option value="UTC">UTC</option>
                    <option value="Asia/Kuala_Lumpur" selected>Malaysia Time (MYT)</option>
                    <option value="America/New_York">Eastern Time (ET)</option>
                  </select>
                </div>

                <p className="settings-hint">Settings are configured by the store administrator.</p>
              </form>
            </section>

            {/* SEO Section */}
            <section aria-labelledby="seo-heading" className="settings-section">
              <h2 id="seo-heading">SEO Configuration</h2>
              
              <div className="settings-form">
                <div className="form-group">
                  <label htmlFor="og-title">Open Graph Title</label>
                  <input 
                    id="og-title"
                    type="text" 
                    value={settingsMap.get('og_title') || 'Garieva Prince - Premium Apparel'} 
                    readOnly
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="og-description">Open Graph Description</label>
                  <textarea id="og-description" disabled rows={3} defaultValue="Premium apparel with authenticity guarantees.">
                    Premium apparel with authenticity guarantees
                  </textarea>
                </div>

                <div className="form-group">
                  <label htmlFor="twitter-card">Twitter Card Type</label>
                  <select id="twitter-card" disabled>
                    <option value="summary">Summary</option>
                    <option value="summary_large_image" selected>Summary with large image</option>
                    <option value="app">App</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Social Links Section */}
            <section aria-labelledby="social-heading" className="settings-section">
              <h2 id="social-heading">Social Media</h2>
              
              <div className="settings-form">
                <div className="form-group">
                  <label htmlFor="instagram">Instagram</label>
                  <input 
                    id="instagram"
                    type="url" 
                    value={settingsMap.get('instagram') || ''} 
                    readOnly
                    placeholder="https://instagram.com/..."
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="facebook">Facebook</label>
                  <input 
                    id="facebook"
                    type="url" 
                    value={settingsMap.get('facebook') || ''} 
                    readOnly
                    placeholder="https://facebook.com/..."
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="contact-email">Contact Email</label>
                  <input 
                    id="contact-email"
                    type="email" 
                    value={settingsMap.get('contact_email') || ''} 
                    readOnly
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="shipping-address">Shipping Address</label>
                  <input 
                    id="shipping-address"
                    type="text" 
                    value={settingsMap.get('shipping_address') || ''} 
                    readOnly
                  />
                </div>

                <p className="settings-hint">Add or update your social media links and contact information.</p>
              </div>
            </section>
          </div>
        </section>
      </>
    );
  }
}
