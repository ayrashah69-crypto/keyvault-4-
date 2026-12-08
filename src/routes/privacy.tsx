import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/Legal";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — KeyVault" },
      { name: "description", content: "How KeyVault collects and protects your data." },
      { property: "og:title", content: "Privacy Policy — KeyVault" },
      { property: "og:description", content: "How KeyVault collects and protects your data." },
    ],
  }),
  component: () => (
    <LegalPage title="Privacy Policy" sections={[
      { h: "Data we collect", p: "Account details, order history and security logs needed to run the service." },
      { h: "Payments", p: "We never store card security codes, UPI PINs or banking passwords." },
      { h: "Your rights", p: "Contact us to access or delete your personal data where the law allows." },
    ]} />
  ),
});
