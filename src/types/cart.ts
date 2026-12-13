export interface CartItem {
  id: string;
  name: string;
  price: number;
  image: string;
  stock: number;
  selectedSize?: string;
  selectedColor?: string;
  quantity: number;
}

export interface ProductVariant {
  size: string;
  color: string;
  price: number;
  stock: number;
}

export interface CartLine extends CartItem {
  productUrl?: string;
}