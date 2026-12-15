import type { Metadata } from "next";
import { OwnershipIntro } from "@/components/ownership/ownership-intro";

export const metadata: Metadata = {
  title: "Digital ownership",
  description: "See how to verify an eligible Garieva Prince garment, claim it in your wardrobe, and transfer it to a new owner.",
};

export default function OwnershipPage() {
  return <OwnershipIntro />;
}
