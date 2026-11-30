import type { Metadata } from "next";
import LegacyWorkspace from "../../components/LegacyWorkspace";

export const metadata: Metadata = {
  title: "Advanced Tools",
  description: "Royaleon advanced Clash Royale deck lab, global-ranked analysis, and card comparisons.",
};

export default function AdvancedPage() {
  return <LegacyWorkspace />;
}
