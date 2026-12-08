import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/Legal";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms and Conditions — KeyVault" },
      { name: "description", content: "Terms governing use of the KeyVault marketplace." },
      { property: "og:title", content: "Terms and Conditions — KeyVault" },
      { property: "og:description", content: "Terms governing use of the KeyVault marketplace." },
    ],
  }),
  component: () => (
    <LegalPage title="Terms and Conditions" sections={[
      { h: "Authorized products only", p: "Only digital products the owner is legally authorized to distribute are sold. Keys that enable cheating, game modification or terms-of-service violations are prohibited." },
      { h: "Accounts", p: "You are responsible for your account. Roles are assigned by the platform only." },
      { h: "Resellers", p: "Resellers must follow pricing rules and applicable laws. Access may be suspended for misuse." },
    ]} />
  ),
});
