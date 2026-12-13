"use client";

import { useState, useEffect, type ChangeEvent, type ReactNode } from "react";



export interface ProductCmsEditorProps {
  productId: string;
  existingData?: Partial<{
    title: string;
    description: string;
    long_description: string | null;
    hero_text: string | null;
    short_caption: string | null;
    seo_title: string | null;
    seo_description: string | null;
  }>;
  onSave: (data: ProductCmsData) => Promise<void>;
  isSaving?: boolean;
}

export interface ProductCmsData {
  title: string;
  description: string;
  long_description: string;
  hero_text: string;
  short_caption: string;
  seo_title: string;
  seo_description: string;
}

const MAX_LENGTHS = {
  title: 200,
  description: 5000,
  longDescription: 10000,
  heroText: 300,
  shortCaption: 150,
  seoTitle: 60,
  seoDescription: 160,
};

export function ProductCmsEditor({ productId, existingData = {}, onSave, isSaving }: ProductCmsEditorProps) {
  const [formData, setFormData] = useState<ProductCmsData>({
    title: existingData.title || "",
    description: existingData.description || "",
    long_description: existingData.long_description || "",
    hero_text: existingData.hero_text || "",
    short_caption: existingData.short_caption || "",
    seo_title: existingData.seo_title || "",
    seo_description: existingData.seo_description || "",
  });

  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof ProductCmsData, string>>>({});

  const handleChange = (field: keyof ProductCmsData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    
    // Clear error when user types
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const validate = (): boolean => {
    const newErrors: Partial<Record<keyof ProductCmsData, string>> = {};
    
    if (!formData.title.trim() || formData.title.trim().length < 5) {
      newErrors.title = "Title requires at least 5 characters (max 200)";
    } else if (formData.title.length > MAX_LENGTHS.title) {
      newErrors.title = `Maximum ${MAX_LENGTHS.title} characters allowed`;
    }

    if (!formData.description.trim()) {
      newErrors.description = "Description is required";
    } else if (formData.description.length > MAX_LENGTHS.description) {
      newErrors.description = `Maximum ${MAX_LENGTHS.description} characters allowed`;
    }

    if (formData.short_caption.length > MAX_LENGTHS.shortCaption) {
      newErrors.short_caption = `Maximum ${MAX_LENGTHS.shortCaption} characters allowed`;
    }

    if (formData.hero_text.length > MAX_LENGTHS.heroText) {
      newErrors.hero_text = `Maximum ${MAX_LENGTHS.heroText} characters allowed`;
    }

    if (!formData.seo_title.trim()) {
      newErrors.seo_title = "SEO title is required";
    } else if (formData.seo_title.length > MAX_LENGTHS.seoTitle) {
      newErrors.seo_title = `Maximum ${MAX_LENGTHS.seoTitle} characters allowed`;
    }

    if (!formData.seo_description.trim()) {
      newErrors.seo_description = "SEO description is required";
    } else if (formData.seo_description.length > MAX_LENGTHS.seoDescription) {
      newErrors.seo_description = `Maximum ${MAX_LENGTHS.seoDescription} characters allowed`;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    
    if (!validate()) {
      setMessage("Please fix the errors below");
      return;
    }

    try {
      await onSave(formData);
      setMessage("Content saved successfully");
      setFormData((prev) => ({ ...prev, title: "", description: "", long_description: "", hero_text: "", short_caption: "", seo_title: "", seo_description: "" }));
    } catch (error) {
      setMessage("Failed to save content. Please try again.");
      console.error(error);
    }
  };

  const formatWordCount = (charCount: number) => {
    return Math.floor(charCount / 1000);
  };

  return (
    <div className="product-cms-editor" data-testid="product-cms-editor">
      <p role="status">{message}</p>
      
      <form onSubmit={handleSubmit} noValidate>
        {/* Product Title */}
        <div className="cms-form-group">
          <label htmlFor={`title-${productId}`} className="cms-label">
            Product Title <span aria-hidden="true" className="required">*</span>
          </label>
          <input
            id={`title-${productId}`}
            type="text"
            value={formData.title}
            onChange={(e) => handleChange("title", e.target.value)}
            maxLength={MAX_LENGTHS.title}
            placeholder="Enter product title (min 5 chars)"
            className="cms-input"
            data-testid="title-input"
          />
          {errors.title && <span role="alert">{errors.title}</span>}
          <span className="char-counter">
            {formData.title.length}/{MAX_LENGTHS.title}
          </span>
        </div>

        {/* Short Caption */}
        <div className="cms-form-group">
          <label htmlFor={`short-caption-${productId}`} className="cms-label">
            Short Caption
          </label>
          <input
            id={`short-caption-${productId}`}
            type="text"
            value={formData.short_caption}
            onChange={(e) => handleChange("short_caption", e.target.value)}
            maxLength={MAX_LENGTHS.shortCaption}
            placeholder="Brief product description for listings"
            className="cms-input"
          />
          {errors.short_caption && <span role="alert">{errors.short_caption}</span>}
          <span className="char-counter">
            {formData.short_caption.length}/{MAX_LENGTHS.shortCaption}
          </span>
        </div>

        {/* SEO Title */}
        <div className="cms-form-group">
          <label htmlFor={`seo-title-${productId}`} className="cms-label">
            SEO Page Title <span aria-hidden="true" className="required">*</span>
          </label>
          <input
            id={`seo-title-${productId}`}
            type="text"
            value={formData.seo_title}
            onChange={(e) => handleChange("seo_title", e.target.value)}
            maxLength={MAX_LENGTHS.seoTitle}
            placeholder="SEO-optimized page title"
            className="cms-input"
          />
          {errors.seo_title && <span role="alert">{errors.seo_title}</span>}
          <span className="char-counter">
            {formData.seo_title.length}/{MAX_LENGTHS.seoTitle}
          </span>
        </div>

        {/* SEO Description */}
        <div className="cms-form-group">
          <label htmlFor={`seo-description-${productId}`} className="cms-label">
            SEO Meta Description <span aria-hidden="true" className="required">*</span>
          </label>
          <textarea
            id={`seo-description-${productId}`}
            value={formData.seo_description}
            onChange={(e) => handleChange("seo_description", e.target.value)}
            maxLength={MAX_LENGTHS.seoDescription}
            rows={3}
            placeholder="Compelling product description for search engines (max 160 chars)"
            className="cms-input"
          />
          {errors.seo_description && <span role="alert">{errors.seo_description}</span>}
          <span className="char-counter">
            {formData.seo_description.length}/{MAX_LENGTHS.seoDescription}
          </span>
        </div>

        {/* Short Description */}
        <div className="cms-form-group">
          <label htmlFor={`description-${productId}`} className="cms-label">
            Short Description <span aria-hidden="true" className="required">*</span>
          </label>
          <textarea
            id={`description-${productId}`}
            value={formData.description}
            onChange={(e) => handleChange("description", e.target.value)}
            maxLength={MAX_LENGTHS.description}
            rows={4}
            placeholder="Brief product description (max 5000 chars)"
            className="cms-input"
            data-testid="description-input"
          />
          {errors.description && <span role="alert">{errors.description}</span>}
          <span className="char-counter">
            {formatWordCount(formData.description.length)}k/{Math.floor(MAX_LENGTHS.description / 1000)}
          </span>
        </div>

        {/* Long Description */}
        <div className="cms-form-group cms-full-width">
          <label htmlFor={`long-description-${productId}`} className="cms-label">
            Long Product Description <span aria-hidden="true" className="required">*</span>
          </label>
          <p className="field-hint">
            Rich text editor with formatting tools. Use this for detailed product information, features, and specifications.
          </p>
          
          <div className="rich-text-editor-container">
            {/* Toolbar */}
            <div className="editor-toolbar" role="toolbar" aria-label="Rich text editor toolbar">
              <button type="button" className="editor-btn" onClick={() => {}}>
                <span className="format-icon bold">B</span>
              </button>
              <button type="button" className="editor-btn" onClick={() => {}}>
                <span className="format-icon italic">I</span>
              </button>
              <button type="button" className="editor-btn" onClick={() => {}}>
                <span className="format-icon underline">U</span>
              </button>
              <div className="editor-divider" />
              <select className="editor-select" disabled aria-label="Heading levels">
                <option value="">Headings...</option>
                <option value="h1">H1 - Main Heading</option>
                <option value="h2">H2 - Section Heading</option>
                <option value="h3">H3 - Subsection</option>
              </select>
            </div>

            {/* Editor Content Area */}
            <div className="rich-text-editor" data-testid="long-description-editor">
              <textarea
                id={`long-description-${productId}`}
                value={formData.long_description}
                onChange={(e) => handleChange("long_description", e.target.value)}
                rows={15}
                placeholder="Write your detailed product description here..."
                className="editor-textarea"
                data-testid="longdescription-input"
              />
            </div>

            {/* Word/Character Count */}
            <div className="editor-word-count">
              {formatWordCount(formData.long_description.length)}k words used / {Math.floor(MAX_LENGTHS.longDescription / 1000)}k max
            </div>
          </div>

          {errors.long_description && <span role="alert">{errors.long_description}</span>}
        </div>

        {/* Hero Text */}
        <div className="cms-form-group">
          <label htmlFor={`hero-text-${productId}`} className="cms-label">
            Hero Text (Homepage Featured)
          </label>
          <input
            id={`hero-text-${productId}`}
            type="text"
            value={formData.hero_text}
            onChange={(e) => handleChange("hero_text", e.target.value)}
            maxLength={MAX_LENGTHS.heroText}
            placeholder="Promotional banner text"
            className="cms-input"
          />
          {errors.hero_text && <span role="alert">{errors.hero_text}</span>}
          <span className="char-counter">
            {formData.hero_text.length}/{MAX_LENGTHS.heroText}
          </span>
        </div>

        {/* Action Buttons */}
        <div className="cms-form-actions" data-testid="form-actions">
          <button type="submit" disabled={isSaving} className="btn btn-primary" aria-busy={isSaving}>
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>

        {/* Save as Draft hint */}
        <p className="field-hint">
          Tip: Use the save button to store your changes. Click outside this panel to dismiss any inline messages.
        </p>
      </form>
    </div>
  );
}

export default ProductCmsEditor;