import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/Legal";

export const Route = createFileRoute("/refund")({
  head: () => ({
    meta: [
      { title: "Refund Policy — KeyVault" },
      { name: "description", content: "Refund eligibility for KeyVault purchases." },
      { property: "og:title", content: "Refund Policy — KeyVault" },
      { property: "og:description", content: "Refund eligibility for KeyVault purchases." },
    ],
  }),
  component: () => (
    <LegalPage title="Refund Policy" sections={[
      { h: "Digital keys", p: "Revealed keys are generally non-refundable unless defective." },
      { h: "Defective keys", p: "Open a support ticket within 7 days. Verified defective keys are replaced or refunded to your wallet." },
      { h: "Memberships", p: "Membership fees are non-refundable once activated, except where required by law." },
    ]} />
  ),
});
