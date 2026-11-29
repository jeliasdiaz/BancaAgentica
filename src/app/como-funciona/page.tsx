import type { Metadata } from "next";
import { Suspense } from "react";
import { TourSlides } from "@/components/tour-slides";
import { currentAccount } from "@/server/current-account";

// /como-funciona: the first-run tour (four screens) that Inicio sends a new visitor to. Its last
// screen opens step 1; on the shared account it first creates the visitor's own demo account.

export const metadata: Metadata = { title: "Cómo funciona · Mandatos para Belo" };

export default function HowItWorksPage() {
  return (
    <Suspense fallback={<TourSlides needsAccount />}>
      <TourContent />
    </Suspense>
  );
}

async function TourContent() {
  const { canDecide } = await currentAccount();
  return <TourSlides needsAccount={!canDecide} />;
}
