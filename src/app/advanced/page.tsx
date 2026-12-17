import type { Metadata } from "next";
import { AdvancedRedirect } from "../../components/AdvancedRedirect";

export const metadata: Metadata = {
  title: "Royaleon — Unified Workspace",
  description: "All unique Royaleon tools are unified in the main workspace.",
};

export default function AdvancedPage() {
  return <AdvancedRedirect />;
}
