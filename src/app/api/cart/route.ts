import { AccessError, requireUser } from "@/lib/auth/session";
import { CartItem } from "@/types/cart";

interface AddItemRequest {
  item: {
    name: string;
    price: number;
    image: string;
    stock: number;
    selectedSize?: string;
    selectedColor?: string;
  };
}

interface UpdateQuantityRequest {
  id: string;
  quantity: number;
}

interface RemoveItemRequest {
  id: string;
}

// In-memory cart storage (replace with D1 database in production)
const cartStore = new Map<string, CartItem>();

async function getCart(user: any): Promise<CartItem[]> {
  if (!user.id) return [];
  return Array.from(cartStore.values());
}

async function saveCart(items: CartItem[]): Promise<void> {
  // Persist to D1 database here in production
  // For now, use session storage as a fallback
  if (typeof window !== "undefined") {
    const stored = sessionStorage.getItem("garieva_cart");
    const previousItems: Record<string, CartItem> = JSON.parse(stored || "{}");
    
    items.forEach((item) => {
      previousItems[item.id] = item;
    });
    
    sessionStorage.setItem("garieva_cart", JSON.stringify(previousItems));
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const cartItems = await getCart(user);
    
    // Sort items by ID (most recent first) and return
    return Response.json({ items: cartItems }, { status: 200 });
  } catch (error) {
    if (error instanceof AccessError) {
      return Response.json({ error: "Not authenticated" }, { status: error.status });
    }
    console.error("Get cart failed:", error);
    return Response.json({ error: "Failed to retrieve cart" }, { status: 500 });
  }
}

const MAX_CART_ITEMS = 30;

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    
    // Check if this is an add action or save existing cart
    const body = await request.json();
    const { action, item } = body;
    
    if (action === "add") {
      // Validate stock availability
      if (!item.stock || item.stock < 1) {
        return Response.json({ error: "Out of stock" }, { status: 409 });
      }

      const newCartItem: CartItem = {
        ...item,
        id: crypto.randomUUID(),
        quantity: 1,
      };
      
      cartStore.set(newCartItem.id, newCartItem);
      
      // Also persist to sessionStorage for resilience
      if (typeof window !== "undefined") {
        const stored = sessionStorage.getItem("garieva_cart");
        const previousItems: Record<string, CartItem> = JSON.parse(stored || "{}");
        previousItems[newCartItem.id] = newCartItem;
        sessionStorage.setItem("garieva_cart", JSON.stringify(previousItems));
      }
      
      return Response.json({ success: true, cartItems: Array.from(cartStore.values()) }, { status: 201 });
    } else if (action === "updateQuantity") {
      const { id, quantity } = body;
      const existingItem = cartStore.get(id);
      
      if (!existingItem) {
        return Response.json({ error: "Item not found" }, { status: 404 });
      }
      
      // Validate stock availability
      if (quantity > existingItem.stock) {
        return Response.json(
          { error: `Maximum quantity is ${existingItem.stock}` },
          { status: 409 }
        );
      }
      
      existingItem.quantity = Math.min(quantity, existingItem.stock);
      
      // Persist update
      if (typeof window !== "undefined") {
        const stored = sessionStorage.getItem("garieva_cart");
        const previousItems: Record<string, CartItem> = JSON.parse(stored || "{}");
        previousItems[id] = existingItem;
        sessionStorage.setItem("garieva_cart", JSON.stringify(previousItems));
      }
      
      return Response.json({ success: true }, { status: 200 });
    } else if (action === "removeItem") {
      const { id } = body;
      cartStore.delete(id);
      
      // Persist removal
      if (typeof window !== "undefined") {
        const stored = sessionStorage.getItem("garieva_cart");
        const previousItems: Record<string, CartItem> = JSON.parse(stored || "{}");
        delete previousItems[id];
        sessionStorage.setItem("garieva_cart", JSON.stringify(previousItems));
      }
      
      return Response.json({ success: true }, { status: 200 });
    } else if (action === "clear") {
      cartStore.clear();
      sessionStorage.removeItem("garieva_cart");
      return Response.json({ success: true }, { status: 200 });
    }
    
    // Default to saving existing cart state
    const currentItems = Array.from(cartStore.values());
    await saveCart(currentItems);
    return Response.json({ items: currentItems }, { status: 200 });
  } catch (error) {
    if (error instanceof AccessError) {
      return Response.json({ error: "Not authenticated" }, { status: error.status });
    }
    console.error("Cart operation failed:", error);
    return Response.json({ error: "Failed to process cart request" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    const body = await request.json();
    
    // Handle specific updates (can be extended for partial updates)
    const { action, id, quantity } = body;
    
    if (action === "updateQuantity") {
      let item = cartStore.get(id);
      
      if (!item) {
        return Response.json({ error: "Item not found" }, { status: 404 });
      }
      
      // Validate stock availability
      if (quantity > item.stock) {
        return Response.json(
          { error: `Maximum quantity is ${item.stock}` },
          { status: 409 }
        );
      }
      
      item = { ...item, quantity };
      cartStore.set(id, item);
      
      // Persist update
      if (typeof window !== "undefined") {
        const stored = sessionStorage.getItem("garieva_cart");
        const previousItems: Record<string, CartItem> = JSON.parse(stored || "{}");
        previousItems[id] = item;
        sessionStorage.setItem("garieva_cart", JSON.stringify(previousItems));
      }
      
      return Response.json({ success: true }, { status: 200 });
    } else if (action === "removeItem") {
      const item = cartStore.get(id);
      
      if (!item) {
        return Response.json({ error: "Item not found" }, { status: 404 });
      }
      
      cartStore.delete(id);
      
      // Persist removal
      if (typeof window !== "undefined") {
        const stored = sessionStorage.getItem("garieva_cart");
        const previousItems: Record<string, CartItem> = JSON.parse(stored || "{}");
        delete previousItems[id];
        sessionStorage.setItem("garieva_cart", JSON.stringify(previousItems));
      }
      
      return Response.json({ success: true }, { status: 200 });
    }
    
    // Default PATCH returns current cart state
    const items = await getCart(user);
    return Response.json({ items }, { status: 200 });
  } catch (error) {
    if (error instanceof AccessError) {
      return Response.json({ error: "Not authenticated" }, { status: error.status });
    }
    console.error("Patch cart failed:", error);
    return Response.json({ error: "Failed to process cart update" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireUser();
    
    // Clear all items from both storage backends
    cartStore.clear();
    
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("garieva_cart");
    }
    
    return Response.json({ success: true, message: "Cart cleared" }, { status: 200 });
  } catch (error) {
    if (error instanceof AccessError) {
      return Response.json({ error: "Not authenticated" }, { status: error.status });
    }
    console.error("Delete cart failed:", error);
    return Response.json({ error: "Failed to clear cart" }, { status: 500 });
  }
}