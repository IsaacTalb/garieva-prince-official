import { PageIntro } from "@/components/shared/page-intro";
import { OwnershipIntro } from "@/components/ownership/ownership-intro";

export const metadata = {
  title: "Digital ownership",
  description: "Understand the Garieva Prince garment passport, ownership codes, and wardrobe privacy.",
};

export default function OwnershipPage() {
  return (
    <>
      <PageIntro eyebrow="Digital ownership" title="Your piece. Your story.">
        <p>A digital passport records the details of an eligible garment. Your wardrobe is where a piece can be linked to you.</p>
      </PageIntro>
      <OwnershipIntro />
    </>
  );
}
