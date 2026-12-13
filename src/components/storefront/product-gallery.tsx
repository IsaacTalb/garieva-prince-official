"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, X as CloseIcon, ZoomIn, Maximize } from "lucide-react";

interface ProductGalleryProps {
  images: string[];
  onImageSelect?: (imageIndex: number) => void;
  className?: string;
}

export function ProductGallery({ 
  images = [], 
  onImageSelect,
  className = "" 
}: ProductGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const galleryRef = useRef<HTMLDivElement>(null);

  const swipeInfo = useRef<{ startX: number; startTime: number } | null>(null);

  // Handle touch/swipe for mobile
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    swipeInfo.current = { startX: e.touches[0].clientX, startTime: performance.now() };
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!swipeInfo.current) return;
    
    const deltaX = e.touches[0].clientX - swipeInfo.current.startX;
    const distance = Math.abs(deltaX);
    
    if (distance > 50) {
      // Horizontal scroll detected
      e.preventDefault();
      if (deltaX < 0 && images.length > 1) {
        setSelectedIndex((prev) => Math.min(images.length - 1, prev + 1));
      } else if (deltaX > 0 && images.length > 1) {
        setSelectedIndex((prev) => Math.max(0, prev - 1));
      }
      swipeInfo.current = null;
    }
  }, [images.length]);

  const handleTouchEnd = useCallback(() => {
    swipeInfo.current = null;
  }, []);

  const closeFullscreen = useCallback(() => {
    setIsFullscreen(false);
    document.body.style.overflow = "";
    
    // Exit full screen API if active
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    }
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isFullscreen && !galleryRef.current?.contains(document.activeElement)) return;
      if (isFullscreen && document.activeElement?.closest('.product-gallery-modal') === null) {
        closeFullscreen();
        return;
      }
      
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          setSelectedIndex((prev) => Math.max(0, prev - 1));
          break;
        case "ArrowRight":
          e.preventDefault();
          setSelectedIndex((prev) => Math.min(images.length - 1, prev + 1));
          break;
        case "Escape":
          closeFullscreen();
          break;
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [images.length, isFullscreen, closeFullscreen]);

  const openFullscreen = useCallback(() => {
    if (isFullscreen) return;
    
    setIsFullscreen(true);
    document.body.style.overflow = "hidden";
    
    // Focus trap
    const modal = document.querySelector('.product-gallery-modal') as HTMLElement | null;
    if (modal) {
      modal.focus();
      const focusableElements = modal.querySelectorAll(
        'button, [href], input:not([type=hidden]), textarea'
      ) as NodeListOf<HTMLElement>;
      
      if (focusableElements.length > 0) {
        focusableElements[0].focus();
      }
    }

    // Handle full screen API for true fullscreen on large screens
    const imageEl = document.querySelector('.fullscreen-gallery-image') as HTMLElement | null;
    if (imageEl && !isFullscreen && images.length > 1) {
      imageEl.requestFullscreen?.({ navigationUI: "auto" });
    }
  }, [images.length, isFullscreen]);

  if (images.length === 0) return null;

  const primaryImageSrc = images[selectedIndex] || images[0];

  return (
    <div className={`product-gallery ${className}`} ref={galleryRef} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}>
      {/* Main image container */}
      <div className="primary-image-wrapper" role="img" aria-label={`Product gallery showing ${images.length} images`}>
        {isFullscreen && (
          <button 
            type="button" 
            onClick={closeFullscreen}
            className="product-gallery-close-btn"
            aria-label="Close fullscreen viewer"
          >
            <Maximize size={20} />
          </button>
        )}

        {isFullscreen && (
          <>
            <button 
              type="button" 
              onClick={() => setSelectedIndex((prev) => Math.max(0, prev - 1))}
              className="product-gallery-nav-btn product-gallery-nav-prev"
              aria-label="Previous image"
            >
              <ChevronLeft size={24} />
            </button>
            
            <button 
              type="button" 
              onClick={() => setSelectedIndex((prev) => Math.min(images.length - 1, prev + 1))}
              className="product-gallery-nav-btn product-gallery-nav-next"
              aria-label="Next image"
            >
              <ChevronRight size={24} />
            </button>
          </>
        )}

        {images.length > 1 && (
          <span 
            onClick={() => setSelectedIndex((prev) => Math.max(0, prev - 1))}
            className="product-gallery-prev-btn"
            aria-label={`Previous image ${selectedIndex + 1} of ${images.length}`}
          >
            <ChevronLeft size={20} />
          </span>
        )}

        {images.length > 1 && (
          <span 
            onClick={() => setSelectedIndex((prev) => Math.min(images.length - 1, prev + 1))}
            className="product-gallery-next-btn"
            aria-label={`Next image ${selectedIndex + 2} of ${images.length}`}
          >
            <ChevronRight size={20} />
          </span>
        )}

        <Image
          src={primaryImageSrc || "/placeholder.svg"}
          alt="Product"
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 60vw"
          className="gallery-image"
          priority
        />

        <span 
          onClick={openFullscreen}
          aria-label="Expand to fullscreen viewer"
          className="product-gallery-zoom-btn"
        >
          {isFullscreen ? (
            <CloseIcon size={20} aria-hidden="true" />
          ) : (
            <Maximize size={18} />
          )}
        </span>

        {/* Image index indicator */}
        {images.length > 1 && (
          <span className="product-gallery-index" aria-label={`Image ${selectedIndex + 1} of ${images.length}`}>
            {selectedIndex + 1} / {images.length}
          </span>
        )}
      </div>

      {/* Thumbnail navigation */}
      {images.length > 1 && (
        <nav 
          className="thumbnail-nav"
          role="navigation"
          aria-label="Product gallery thumbnails"
        >
          <ol start={0}>
            {images.map((image, index) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => setSelectedIndex(index)}
                  className={`thumbnail ${index === selectedIndex ? 'selected' : ''}`}
                  aria-current={index === selectedIndex ? 'page' : undefined}
                  aria-label={`View image ${index + 1} of ${images.length}`}
                >
                  <Image 
                    src={image || "/placeholder.svg"} 
                    alt=""
                    unoptimized
                    sizes="32px"
                  />
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {/* Fullscreen modal for accessibility */}
      {isFullscreen && (
        <div className="product-gallery-modal" role="dialog" aria-modal="true">
          <Image
            src={primaryImageSrc || "/placeholder.svg"}
            alt="Product full screen view"
            fill
            priority
          />
          <p className="sr-only">Fullscreen product image: {images[selectedIndex] || images[0]}</p>
        </div>
      )}
    </div>
  );
}

export default ProductGallery;