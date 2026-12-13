"use client";

import { createContext, useContext, useState, useEffect, useCallback } from "react";

interface CartItem {
  id: string;
  name: string;
  price: number;
  image: string;
  stock: number;
  selectedSize?: string;
  selectedColor?: string;
  quantity: number;
}

interface CartContextType {
  items: CartItem[];
  subtotal: number;
  addItem: (item: Omit<CartItem, "id" | "quantity">) => Promise<void>;
  updateQuantity: (id: string, quantity: number) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  emptyCart: () => Promise<void>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);

  const saveCart = useCallback(async (cartItems: CartItem[]) => {
    try {
      const response = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: cartItems }),
      });
      if (response.ok) {
        setItems(cartItems);
      }
    } catch (error) {
      console.error("Failed to save cart:", error);
    }
  }, []);

  const loadCart = useCallback(async () => {
    try {
      const response = await fetch("/api/cart", {
        headers: { "Content-Type": "application/json" },
      });
      if (response.ok) {
        const cart = await response.json();
        setItems(cart.items || []);
      }
    } catch (error) {
      console.error("Failed to load cart:", error);
      saveCart([]);
    }
  }, [saveCart]);

  // Load cart from API on mount
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadCart();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [loadCart]);

  const addItem = useCallback(
    async (item: Omit<CartItem, "id" | "quantity">) => {
      try {
        const response = await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "add", item }),
        });

        if (response.ok) {
          // Reload cart to get updated state
          const cartResponse = await fetch("/api/cart");
          const cart = await cartResponse.json();
          setItems(cart.items || []);
        } else {
          const error = await response.json();
          throw new Error(error.error || "Failed to add item to cart");
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        alert(message || "Failed to add item to cart. Check stock availability.");
      }
    },
    []
  );

  const updateQuantity = useCallback(
    async (id: string, quantity: number) => {
      try {
        const response = await fetch("/api/cart", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "updateQuantity", id, quantity }),
        });

        if (response.ok) {
          // Reload cart to get updated state
          const cartResponse = await fetch("/api/cart");
          const cart = await cartResponse.json();
          setItems(cart.items || []);
        } else {
          const error = await response.json();
          throw new Error(error.error || "Failed to update quantity");
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        alert(message || "Failed to update quantity. Check stock availability.");
      }
    },
    []
  );

  const removeItem = useCallback(
    async (id: string) => {
      try {
        const response = await fetch("/api/cart", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "removeItem", id }),
        });

        if (response.ok) {
          // Reload cart to get updated state
          const cartResponse = await fetch("/api/cart");
          const cart = await cartResponse.json();
          setItems(cart.items || []);
        } else {
          const error = await response.json();
          throw new Error(error.error || "Failed to remove item");
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        alert(message || "Failed to remove item from cart.");
      }
    },
    []
  );

  const emptyCart = useCallback(async () => {
    try {
      await fetch("/api/cart", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      setItems([]);
    } catch (error) {
      console.error("Failed to empty cart:", error);
    }
  }, []);

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <CartContext.Provider value={{ items, subtotal, addItem, updateQuantity, removeItem, emptyCart }}>
      {children}
    </CartContext.Provider>
  );
}