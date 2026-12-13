"use client";

import { useState } from "react";
import { PlusCircle, MinusCircle, ShoppingCart, Info, Truck } from "lucide-react";

interface PurchaseControlsProps {
  variantId: string;
  price: number;
  salePrice?: number;
  onAddToCart: (variantId: string, quantity: number) => void | Promise<void>;
  onOpenSizeGuide?: () => void;
  stockStatus: 'in-stock' | 'low-stock' | 'out-of-stock';
  estimatedDelivery?: string;
}

export function PurchaseControls({ 
  variantId,
  price, 
  salePrice, 
  onAddToCart, 
  onOpenSizeGuide,
  stockStatus = 'in-stock',
  estimatedDelivery 
}: PurchaseControlsProps) {
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const [message, setMessage] = useState("");

  const handleAddToCart = async () => {
    if (!variantId || stockStatus === 'out-of-stock' || isAdding) return;
    setMessage("");
    setIsAdding(true);
    try { await onAddToCart(variantId, quantity); }
    catch { setMessage("Could not add this item. Please try again."); }
    finally { setIsAdding(false); }
  };

  const formatPrice = (price: number) => 
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'MMK' }).format(price);

  return (
    <div className="purchase-controls" role="region" aria-label="Product purchase options">
      <p role="status">{message}</p>
      {/* Price section */}
      <div className="price-section">
        <p className="product-name" aria-label="Product name">Select a size</p>
        
        {salePrice ? (
          <div className="price-sale">
            <span 
              className="regular-price" 
              aria-hidden="true"
            >
              {formatPrice(price)}
            </span>
            <span 
              className="sale-price"
              aria-label={`On sale for ${formatPrice(salePrice)}`}
            >
              {formatPrice(salePrice)}
            </span>
            <span 
              className="save-badge"
              aria-label="Save information"
            >
              Save {((price - salePrice) / price * 100).toFixed(0)}%
            </span>
          </div>
        ) : (
          <span 
            className="current-price"
            aria-label="Current price"
          >
            {formatPrice(price)}
          </span>
        )}

        {/* Stock status indicator */}
        <span 
          className={`stock-status ${stockStatus}`}
          role="status"
          aria-live="polite"
        >
          {stockStatus === 'in-stock' && (
            <>In stock and ready to ship</>
          )}
          {stockStatus === 'low-stock' && (
            <>Only a few left — add to cart before they&apos;re gone!</>
          )}
          {stockStatus === 'out-of-stock' && (
            <>Currently out of stock. Sign up for restock notifications.</>
          )}
        </span>

        {/* Delivery estimate */}
        {estimatedDelivery && (
          <div className="delivery-info" role="status" aria-label="Estimated delivery">
            <Truck size={14} />
            Arrives {estimatedDelivery}
          </div>
        )}
      </div>

      {/* Quantity selector */}
      <div 
        className="quantity-selector"
        role="group"
        aria-label="Quantity"
        aria-valuenow={quantity}
        aria-valuemin={1}
        aria-valuemax={stockStatus === 'in-stock' ? 9 : stockStatus === 'low-stock' ? 4 : 0}
      >
        <button 
          type="button"
          onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}
          disabled={stockStatus !== 'in-stock'}
          className="qty-btn qty-minus"
          aria-label="Decrease quantity"
        >
          <MinusCircle size={16} />
        </button>

        <input
          aria-label="Quantity"
          type="number"
          value={quantity}
          onChange={(e) => setQuantity(Math.max(1, Math.min(9, parseInt(e.target.value) || 1)))}
          min={1}
          max={stockStatus === 'in-stock' ? 9 : stockStatus === 'low-stock' ? 4 : 0}
          className="qty-input"
        />

        <button 
          type="button"
          onClick={() => setQuantity((prev) => Math.min(
            stockStatus === 'in-stock' ? 9 : stockStatus === 'low-stock' ? 4 : 0,
            prev + 1
          ))}
          disabled={stockStatus !== 'in-stock'}
          className="qty-btn qty-plus"
          aria-label="Increase quantity"
        >
          <PlusCircle size={16} />
        </button>
      </div>

      {onOpenSizeGuide && <button type="button" onClick={onOpenSizeGuide}><Info size={14} />Size guide</button>}

      {/* Add to cart action */}
      <button 
        type="button"
        onClick={handleAddToCart}
        disabled={stockStatus === 'out-of-stock' || isAdding || !variantId}
        className={`add-to-cart-btn ${isAdding ? 'adding' : ''}`}
        aria-label="Add to shopping cart"
      >
        {isAdding ? (
          <span>Adding?</span>
        ) : (
          <>
            <ShoppingCart size={18} />
            Add to bag — {formatPrice(price)}
          </>
        )}
      </button>

    </div>
  );
}

export default PurchaseControls;