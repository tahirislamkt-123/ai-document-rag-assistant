import { notFound } from "next/navigation";
import { DashboardShell, type DashboardSection } from "@/components/dashboard/dashboard-shell";

const SECTIONS: DashboardSection[] = [
  "overview",
  "analytics",
  "leads",
  "revenue",
  "insights",
  "data",
  "reports",
  "settings",
];

function isDashboardSection(section: string): section is DashboardSection {
  return SECTIONS.some((candidate) => candidate === section);
}

export default async function DashboardSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!isDashboardSection(section)) notFound();
  return <DashboardShell section={section} />;
}
