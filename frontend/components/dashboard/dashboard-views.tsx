"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  BadgeDollarSign,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Database,
  Download,
  FileUp,
  FileSpreadsheet,
  FileChartColumn,
  FileText,
  Lightbulb,
  LockKeyhole,
  Megaphone,
  MousePointer2,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  getCampaignRows,
  getSourceRows,
  INDUSTRIES,
  percentageChange,
  type IndustryKey,
  type IndustryProfile,
  type DateRange,
  type MonthlyMetric,
  type PeriodTotals,
  type SourceRow,
} from "@/lib/dashboard-data";
import { useDashboardPreferences } from "./dashboard-provider";
import { FunnelChart, SourceBars, TrendChart } from "./charts";
import type { DashboardSection } from "./dashboard-shell";

type Kpi = {
  label: string;
  value: string;
  change: number | null;
  note: string;
  icon: typeof TrendingUp;
  tone: "blue" | "violet" | "teal" | "amber";
};

function calculateKpis(
  industry: IndustryKey,
  totals: PeriodTotals,
): Array<Omit<Kpi, "change"> & { raw: number }> {
  const netProfit =
    totals.revenue - totals.marketingSpend - totals.operatingCosts;
  if (industry === "marketing") {
    const roi =
      totals.marketingSpend > 0
        ? (totals.marketingAttributedRevenue - totals.marketingSpend) /
          totals.marketingSpend
        : 0;
    const conversion =
      totals.leads > 0 ? totals.acquiredCustomers / totals.leads : 0;
    const cac =
      totals.acquiredCustomers > 0
        ? totals.marketingSpend / totals.acquiredCustomers
        : 0;
    const ltv =
      totals.acquiredCustomers > 0
        ? (totals.revenue / totals.acquiredCustomers) * 2.4
        : 0;
    const retention =
      totals.activeCustomers > 0
        ? totals.retainedCustomers / totals.activeCustomers
        : 0;
    return [
      { label: "Total revenue", value: formatCurrency(totals.revenue, true), raw: totals.revenue, note: "Across selected period", icon: BadgeDollarSign, tone: "blue" },
      { label: "Net profit", value: formatCurrency(netProfit, true), raw: netProfit, note: "Revenue less demo costs", icon: Wallet, tone: "teal" },
      { label: "Marketing ROI", value: formatPercent(roi), raw: roi, note: "Attributed revenue vs spend", icon: Target, tone: "violet" },
      { label: "Marketing spend", value: formatCurrency(totals.marketingSpend, true), raw: totals.marketingSpend, note: "Campaign investment", icon: Megaphone, tone: "amber" },
      { label: "Total leads", value: formatNumber(totals.leads), raw: totals.leads, note: "All synthetic channels", icon: Users, tone: "blue" },
      { label: "Lead conversion", value: formatPercent(conversion), raw: conversion, note: "Lead to acquired client", icon: MousePointer2, tone: "teal" },
      { label: "Client acquisition cost", value: formatCurrency(cac), raw: cac, note: "Spend per acquired client", icon: Target, tone: "violet" },
      { label: "Estimated client LTV", value: formatCurrency(ltv, true), raw: ltv, note: "Illustrative 2.4× revenue proxy", icon: TrendingUp, tone: "amber" },
      { label: "Client retention", value: formatPercent(retention), raw: retention, note: "Synthetic retained / active clients", icon: Users, tone: "teal" },
    ];
  }

  const leadToConsultation =
    totals.leads > 0 ? totals.consultationsBooked / totals.leads : 0;
  const consultationToSurgery =
    totals.consultationsCompleted > 0
      ? totals.surgeriesCompleted / totals.consultationsCompleted
      : 0;
  const revenuePerSurgery =
    totals.surgeriesCompleted > 0
      ? totals.revenue / totals.surgeriesCompleted
      : 0;
  const costPerQualifiedLead =
    totals.qualifiedLeads > 0
      ? totals.marketingSpend / totals.qualifiedLeads
      : 0;
  const costPerPatient =
    totals.surgeriesCompleted > 0
      ? totals.marketingSpend / totals.surgeriesCompleted
      : 0;
  const cancellationRate =
    totals.consultationsBooked > 0
      ? totals.appointmentCancellations / totals.consultationsBooked
      : 0;
  return [
    { label: "Total enquiries", value: formatNumber(totals.leads), raw: totals.leads, note: "All synthetic lead sources", icon: Users, tone: "blue" },
    { label: "Consultations completed", value: formatNumber(totals.consultationsCompleted), raw: totals.consultationsCompleted, note: "Fictional appointment records", icon: CheckCircle2, tone: "teal" },
    { label: "Surgeries performed", value: formatNumber(totals.surgeriesCompleted), raw: totals.surgeriesCompleted, note: "Operational demo metric only", icon: Scissors, tone: "violet" },
    { label: "Revenue", value: formatCurrency(totals.revenue, true), raw: totals.revenue, note: "Synthetic service revenue", icon: BadgeDollarSign, tone: "blue" },
    { label: "Revenue per surgery", value: formatCurrency(revenuePerSurgery), raw: revenuePerSurgery, note: "Revenue / completed surgeries", icon: TrendingUp, tone: "teal" },
    { label: "Lead → consultation", value: formatPercent(leadToConsultation), raw: leadToConsultation, note: "Booked / total enquiries", icon: MousePointer2, tone: "violet" },
    { label: "Cost per qualified lead", value: formatCurrency(costPerQualifiedLead), raw: costPerQualifiedLead, note: "Marketing spend / qualified leads", icon: Target, tone: "amber" },
    { label: "Appointment cancellations", value: formatPercent(cancellationRate), raw: cancellationRate, note: `${formatNumber(totals.appointmentCancellations)} fictional cancellations`, icon: CalendarDays, tone: "amber" },
    { label: "Consultation → surgery", value: formatPercent(consultationToSurgery), raw: consultationToSurgery, note: "Performed / completed consultation", icon: Scissors, tone: "teal" },
    { label: "Marketing spend", value: formatCurrency(totals.marketingSpend, true), raw: totals.marketingSpend, note: "Synthetic channel investment", icon: Megaphone, tone: "blue" },
    { label: "Cost per acquired patient", value: formatCurrency(costPerPatient), raw: costPerPatient, note: "Spend / performed surgery", icon: Wallet, tone: "violet" },
    { label: "Net operating contribution", value: formatCurrency(netProfit, true), raw: netProfit, note: "Revenue less demo costs", icon: TrendingUp, tone: "amber" },
  ];
}

function MetricGrid({
  industry,
  totals,
  previousTotals,
  compact = false,
}: {
  industry: IndustryKey;
  totals: PeriodTotals;
  previousTotals: PeriodTotals;
  compact?: boolean;
}) {
  const items = calculateKpis(industry, totals);
  const previous = calculateKpis(industry, previousTotals);
  return (
    <div className={`bi-kpi-grid${compact ? " bi-kpi-grid--compact" : ""}`}>
      {items.map((item, index) => {
        const Icon = item.icon;
        const change = previous[index]?.raw
          ? percentageChange(item.raw, previous[index].raw)
          : null;
        return (
          <article className="bi-kpi-card" key={item.label}>
            <div className="bi-kpi-top">
              <span className="bi-kpi-label">{item.label}</span>
              <span className={`bi-kpi-icon bi-kpi-icon--${item.tone}`}>
                <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
              </span>
            </div>
            <strong className="bi-kpi-value">{item.value}</strong>
            <div className="bi-kpi-foot">
              {change === null ? (
                <span className="bi-kpi-neutral">Demo metric</span>
              ) : (
                <span className={change >= 0 ? "bi-kpi-positive" : "bi-kpi-negative"}>
                  {change >= 0 ? (
                    <ArrowUpRight size={14} aria-hidden="true" />
                  ) : (
                    <ArrowDownRight size={14} aria-hidden="true" />
                  )}
                  {formatPercent(Math.abs(change))}
                </span>
              )}
              <span>{change === null ? item.note : "vs previous period"}</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`bi-panel ${className}`}>
      <div className="bi-panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="bi-section-heading">
      <span>{eyebrow}</span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}

function SourceTable({
  rows,
  industry,
  campaignView = false,
}: {
  rows: SourceRow[];
  industry: IndustryKey;
  campaignView?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<keyof SourceRow>("revenue");
  const [descending, setDescending] = useState(true);
  const profile = INDUSTRIES[industry];
  const visibleRows = useMemo(() => {
    const filtered = rows.filter((row) =>
      row.name.toLowerCase().includes(query.trim().toLowerCase()),
    );
    return filtered.sort((left, right) => {
      const a = left[sortKey];
      const b = right[sortKey];
      const comparison =
        typeof a === "string" && typeof b === "string"
          ? a.localeCompare(b)
          : Number(a) - Number(b);
      return descending ? -comparison : comparison;
    });
  }, [descending, query, rows, sortKey]);

  function chooseSort(key: keyof SourceRow) {
    if (sortKey === key) setDescending((value) => !value);
    else {
      setSortKey(key);
      setDescending(true);
    }
  }

  function heading(key: keyof SourceRow, label: string) {
    const active = sortKey === key;
    return (
      <th aria-sort={active ? (descending ? "descending" : "ascending") : "none"}>
        <button type="button" onClick={() => chooseSort(key)}>
          {label}
          <span aria-hidden="true">{active ? (descending ? " ↓" : " ↑") : " ↕"}</span>
        </button>
      </th>
    );
  }

  return (
    <div className="bi-table-wrap">
      <label className="bi-table-search">
        <Search size={15} aria-hidden="true" />
        <span className="bi-visually-hidden">Search channels</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`Search ${campaignView ? "campaigns" : industry === "clinic" ? "lead sources" : "channels"}…`}
        />
      </label>
      <div className="bi-table-scroll">
        <table className="bi-data-table">
          <caption className="bi-visually-hidden">
            synthetic {campaignView ? "campaign performance" : profile.sourceTitle.toLowerCase()} for the selected date range
          </caption>
          <thead>
            <tr>
              {heading("name", campaignView ? "Campaign" : "Source")}
              {heading("leads", profile.leadName)}
              {heading("conversions", industry === "clinic" ? "Completed" : "Converted")}
              {heading("revenue", "Revenue")}
              {heading("spend", "Spend")}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.name}>
                <td><span className="bi-source-dot" />{row.name}</td>
                <td>{formatNumber(row.leads)}</td>
                <td>{formatNumber(row.conversions)}</td>
                <td>{formatCurrency(row.revenue)}</td>
                <td>{formatCurrency(row.spend)}</td>
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={5} className="bi-table-empty">
                  No sources match “{query}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="bi-table-note">Illustrative allocation of synthetic totals · select a column to sort</p>
    </div>
  );
}

function ClientSegments({ activeClients }: { activeClients: number }) {
  const shares = [
    { name: "Retainer partners", share: 0.41, color: "var(--bi-blue)" },
    { name: "Growth accounts", share: 0.34, color: "var(--bi-violet)" },
    { name: "Project-based", share: 0.25, color: "var(--bi-teal)" },
  ];
  const first = Math.round(activeClients * shares[0].share);
  const second = Math.round(activeClients * shares[1].share);
  const counts = [first, second, activeClients - first - second];
  return (
    <Panel title="Client segments" subtitle="Illustrative synthetic account mix">
      <div className="bi-segment-list">
        {shares.map((segment, index) => (
          <div className="bi-segment-row" key={segment.name}>
            <span className="bi-segment-marker" style={{ backgroundColor: segment.color }} />
            <span className="bi-segment-name">{segment.name}</span>
            <span className="bi-segment-track"><i style={{ width: `${segment.share * 100}%`, backgroundColor: segment.color }} /></span>
            <strong>{formatNumber(counts[index])}</strong>
          </div>
        ))}
      </div>
      <p className="bi-table-note">Counts sum to the active-client demo total; segment shares are illustrative assumptions.</p>
    </Panel>
  );
}

function Overview({
  industry,
  points,
  totals,
  previousTotals,
}: {
  industry: IndustryKey;
  points: MonthlyMetric[];
  totals: PeriodTotals;
  previousTotals: PeriodTotals;
}) {
  const sources = getSourceRows(industry, totals);
  const performanceRows =
    industry === "marketing" ? getCampaignRows(totals) : sources;
  const profile = INDUSTRIES[industry];
  const funnel =
    industry === "clinic"
      ? [
          { label: "Enquiries", value: totals.leads },
          { label: "Consultations booked", value: totals.consultationsBooked },
          { label: "Consultations completed", value: totals.consultationsCompleted },
          { label: "Surgeries booked", value: totals.surgeriesBooked },
          { label: "Surgeries performed", value: totals.surgeriesCompleted },
        ]
      : [
          { label: "Leads", value: totals.leads },
          { label: "Qualified leads", value: totals.qualifiedLeads },
          { label: "New clients", value: totals.acquiredCustomers },
        ];

  return (
    <>
      <MetricGrid industry={industry} totals={totals} previousTotals={previousTotals} />
      <div className="bi-content-grid bi-content-grid--wide">
        <Panel
          title="Revenue & investment"
          subtitle="Monthly totals · synthetic demo data"
          action={<span className="bi-chart-period">USD</span>}
          className="bi-panel--chart"
        >
          <TrendChart
            title="Monthly revenue and marketing investment"
            points={points}
            area
            series={[
              { key: "revenue", label: "Revenue", color: "var(--bi-blue)" },
              { key: "marketingSpend", label: "Marketing spend", color: "var(--bi-violet)" },
            ]}
          />
        </Panel>
        <Panel
          title={industry === "clinic" ? "Patient journey" : "Lead conversion"}
          subtitle="Volume by synthetic funnel stage"
          className="bi-panel--funnel"
        >
          <FunnelChart steps={funnel} />
        </Panel>
      </div>
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel
          title={profile.sourceTitle}
          subtitle={`Revenue contribution by ${industry === "clinic" ? "lead source" : "channel"}`}
          action={<span className="bi-subtle-chip">This period</span>}
        >
          <SourceBars rows={sources} title={`${profile.sourceTitle} by revenue`} />
        </Panel>
        <Panel
          title={industry === "marketing" ? "Top-performing campaigns" : "Top-performing lead sources"}
          subtitle="Sorted by revenue · select a column to reorder"
        >
          <SourceTable
            rows={performanceRows}
            industry={industry}
            campaignView={industry === "marketing"}
          />
        </Panel>
      </div>
      {industry === "marketing" && (
        <div className="bi-content-grid bi-content-grid--equal">
          <ClientSegments activeClients={totals.activeCustomers} />
          <Panel title="Growth at a glance" subtitle="Period comparison based on synthetic monthly values">
            <div className="bi-growth-summary">
              <span className="bi-growth-icon"><TrendingUp size={18} /></span>
              <div>
                <strong>Trend view reflects the selected period</strong>
                <p>Use the period selector to compare monthly demo totals against the immediately preceding window. This synthetic series is not a forecast.</p>
              </div>
            </div>
          </Panel>
        </div>
      )}
      <RecentActivity industry={industry} />
    </>
  );
}

function RecentActivity({ industry }: { industry: IndustryKey }) {
  const entries =
    industry === "clinic"
      ? [
          ["Monthly demo summary refreshed", "Today · Synthetic workspace"],
          ["Appointment funnel view available", "Yesterday · Demo analytics"],
          ["Patient source breakdown updated", "Nov 21 · Synthetic profile"],
        ]
      : [
          ["Monthly demo summary refreshed", "Today · Synthetic workspace"],
          ["Channel comparison view available", "Yesterday · Demo analytics"],
          ["Campaign performance preview updated", "Nov 21 · Synthetic profile"],
        ];
  return (
    <Panel title="Recent workspace activity" subtitle="Interface activity only · no real business events">
      <ul className="bi-activity-list">
        {entries.map(([title, meta], index) => (
          <li key={title}>
            <span className={`bi-activity-icon bi-activity-icon--${index}`}>
              {index === 0 ? <Sparkles size={16} /> : index === 1 ? <BarChart3 size={16} /> : <Database size={16} />}
            </span>
            <span className="bi-activity-copy"><strong>{title}</strong><small>{meta}</small></span>
            <span className="bi-activity-time">{index === 0 ? "Just now" : `${index}d ago`}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Analytics({
  industry,
  points,
  totals,
}: {
  industry: IndustryKey;
  points: MonthlyMetric[];
  totals: PeriodTotals;
}) {
  const sources = getSourceRows(industry, totals);
  return (
    <>
      <SectionHeading
        eyebrow="Explore trends"
        title="Performance across time"
        description="Use the date range above to compare six months, one year, three years, or a full 20-year synthetic history."
      />
      <div className="bi-content-grid bi-content-grid--wide">
        <Panel title="Revenue, spend & operating costs" subtitle={`${points.length} monthly synthetic observations`} className="bi-panel--chart">
          <TrendChart
            title="Historical monthly revenue and costs"
            points={points}
            area
            series={[
              { key: "revenue", label: "Revenue", color: "var(--bi-blue)" },
              { key: "marketingSpend", label: "Marketing spend", color: "var(--bi-violet)" },
              { key: "operatingCosts", label: "Operating costs", color: "var(--bi-teal)" },
            ]}
          />
        </Panel>
        <Panel title="Lead volume over time" subtitle="Total and qualified lead records" className="bi-panel--chart">
          <TrendChart
            title="Monthly lead and qualified lead counts"
            points={points}
            series={[
              { key: "leads", label: industry === "clinic" ? "Enquiries" : "Leads", color: "var(--bi-blue)" },
              { key: "qualifiedLeads", label: "Qualified", color: "var(--bi-teal)" },
            ]}
            currency={false}
          />
        </Panel>
      </div>
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel title={INDUSTRIES[industry].sourceTitle} subtitle="Selected-period synthetic revenue allocation">
          <SourceBars rows={sources} title={`${INDUSTRIES[industry].sourceTitle} by revenue`} />
        </Panel>
        <Panel title="How to read this history" subtitle="Synthetic, deterministic demonstration dataset">
          <div className="bi-history-note">
            <span className="bi-history-icon"><CalendarDays size={18} /></span>
            <div>
              <strong>2006–2025 monthly demo series</strong>
              <p>These generated records show how a long-range view could look. No company or clinic historical records have been imported.</p>
              <span className="bi-evidence-pill"><ShieldCheck size={13} /> Demo provenance: generated in frontend</span>
            </div>
          </div>
        </Panel>
      </div>
    </>
  );
}

function Leads({
  industry,
  totals,
}: {
  industry: IndustryKey;
  totals: PeriodTotals;
}) {
  const rows = getSourceRows(industry, totals);
  const steps =
    industry === "clinic"
      ? [
          { label: "Enquiries", value: totals.leads },
          { label: "Qualified enquiries", value: totals.qualifiedLeads },
          { label: "Consultations booked", value: totals.consultationsBooked },
          { label: "Consultations completed", value: totals.consultationsCompleted },
          { label: "Surgeries performed", value: totals.surgeriesCompleted },
        ]
      : [
          { label: "Leads received", value: totals.leads },
          { label: "Qualified leads", value: totals.qualifiedLeads },
          { label: "New clients", value: totals.acquiredCustomers },
        ];
  return (
    <>
      <SectionHeading
        eyebrow={industry === "clinic" ? "Enquiry operations" : "Acquisition"}
        title={industry === "clinic" ? "Patient journey" : "Lead intelligence"}
        description={industry === "clinic"
          ? "Explore synthetic enquiry, consultation, and booking stages. This is an operational demo, not clinical advice."
          : "Follow synthetic leads from initial source through qualification and client conversion."}
      />
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel title={industry === "clinic" ? "Appointment & surgery funnel" : "Lead conversion funnel"} subtitle="Counts reconcile across the selected demo period">
          <FunnelChart steps={steps} />
        </Panel>
        <Panel title="Source mix" subtitle="Lead volume from illustrative channels">
          <SourceBars rows={rows} metric="leads" title={`${INDUSTRIES[industry].sourceTitle} by lead volume`} />
        </Panel>
      </div>
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel title="Source conversion" subtitle="Synthetic lead and completed conversion counts">
          <SourceBars rows={rows} metric="conversions" title="Conversions by synthetic source" />
        </Panel>
        <Panel title="Lead source details" subtitle="Search and sort the demo breakdown">
          <SourceTable rows={rows} industry={industry} />
        </Panel>
      </div>
      {industry === "clinic" && (
        <div className="bi-safety-note">
          <ShieldCheck size={17} />
          <p>These fictional counts are for interface demonstration only. No patient information is present, and no clinical, diagnostic, or treatment recommendations are provided.</p>
        </div>
      )}
    </>
  );
}

function Revenue({
  industry,
  points,
  totals,
}: {
  industry: IndustryKey;
  points: MonthlyMetric[];
  totals: PeriodTotals;
}) {
  const netProfit = totals.revenue - totals.marketingSpend - totals.operatingCosts;
  const rows = getSourceRows(industry, totals);
  return (
    <>
      <SectionHeading eyebrow="Financial performance" title="Revenue & profitability" description="Review fictional revenue, acquisition spend, and operating costs in one place." />
      <div className="bi-finance-strip">
        <div><span>Revenue</span><strong>{formatCurrency(totals.revenue, true)}</strong></div>
        <div><span>Marketing investment</span><strong>{formatCurrency(totals.marketingSpend, true)}</strong></div>
        <div><span>Operating costs</span><strong>{formatCurrency(totals.operatingCosts, true)}</strong></div>
        <div><span>Demo operating contribution</span><strong className={netProfit < 0 ? "bi-value-negative" : ""}>{formatCurrency(netProfit, true)}</strong></div>
      </div>
      <Panel title="Revenue and costs" subtitle="Monthly synthetic totals" className="bi-panel--chart">
        <TrendChart
          title="Revenue and spending over time"
          points={points}
          area
          series={[
            { key: "revenue", label: "Revenue", color: "var(--bi-blue)" },
            { key: "marketingSpend", label: "Marketing spend", color: "var(--bi-violet)" },
            { key: "operatingCosts", label: "Operating costs", color: "var(--bi-teal)" },
          ]}
        />
      </Panel>
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel title="Revenue by source" subtitle="Illustrative allocation of period totals">
          <SourceBars rows={rows} title="Revenue by synthetic source" />
        </Panel>
        {industry === "clinic" ? (
          <Panel title="Revenue per completed surgery" subtitle="Revenue divided by fictional completed procedures">
            <div className="bi-highlight-metric">
              <span className="bi-kpi-icon bi-kpi-icon--teal"><Scissors size={18} /></span>
              <strong>{formatCurrency(totals.surgeriesCompleted ? totals.revenue / totals.surgeriesCompleted : 0)}</strong>
              <span>Average across the selected synthetic period</span>
              <p>Operational reporting metric only — not a clinical outcome measure.</p>
            </div>
          </Panel>
        ) : (
          <Panel title="Marketing return (demo)" subtitle="Attributed revenue relative to marketing investment">
            <div className="bi-highlight-metric">
              <span className="bi-kpi-icon bi-kpi-icon--violet"><Target size={18} /></span>
              <strong>{formatPercent(totals.marketingSpend ? (totals.marketingAttributedRevenue - totals.marketingSpend) / totals.marketingSpend : 0)}</strong>
              <span>Illustrative marketing return on investment</span>
              <p>Uses generated attribution assumptions; it is not measured campaign performance.</p>
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}

const INSIGHT_COPY: Record<IndustryKey, Array<{ type: string; title: string; summary: string; evidence: string; action: string; confidence: string; tone: string }>> = {
  marketing: [
    { type: "OPPORTUNITY", title: "Referral channel shows efficient demo conversion", summary: "In this synthetic profile, referrals account for a smaller share of leads but a larger share of conversions.", evidence: "Illustrative source allocation · selected period", action: "Review how a real referral programme would be measured.", confidence: "Demo evidence · no model confidence", tone: "teal" },
    { type: "TREND", title: "Revenue series trends upward over the sample horizon", summary: "Generated monthly values include a gradual growth component and seasonality by design.", evidence: "Frontend-generated monthly series · 2006–2025", action: "Connect a verified dataset before interpreting business trends.", confidence: "Synthetic trend · not a forecast", tone: "blue" },
    { type: "WATCH", title: "Paid channels carry most of the illustrative spend", summary: "The demo allocation assigns a larger spend share to paid search and paid social.", evidence: "Assumed channel mix · fictional dataset", action: "Compare against actual channel costs after data integration.", confidence: "Assumption · not a recommendation", tone: "amber" },
  ],
  clinic: [
    { type: "OPPORTUNITY", title: "Referral source has a larger demo conversion share", summary: "This fictional channel mix assigns referral enquiries a higher conversion share than lead share.", evidence: "Illustrative lead-source allocation · selected period", action: "Review how referrals could be tracked in a future dataset.", confidence: "Demo evidence · no model confidence", tone: "teal" },
    { type: "TREND", title: "Consultation stages are shown as a reconciled funnel", summary: "Generated bookings, completions, and performed procedures are linked by the demo data model.", evidence: "Frontend-generated operational counts · selected period", action: "Validate stage definitions with authorised clinic operators.", confidence: "Synthetic trend · not a forecast", tone: "blue" },
    { type: "WATCH", title: "Cancellation rate is a fictional operating metric", summary: "Appointment cancellations are generated as a fixed illustrative share of booked consultations.", evidence: "Assumed cancellation rate · fictional dataset", action: "Connect audited operational records before drawing conclusions.", confidence: "Assumption · not a recommendation", tone: "amber" },
  ],
};

function Insights({
  industry,
  datasetId,
}: {
  industry: IndustryKey;
  datasetId?: string | null;
}) {
  if (datasetId) return <ImportedDatasetInsights datasetId={datasetId} />;
  return (
    <>
      <div className="bi-insights-callout">
        <span className="bi-insights-callout-icon"><Sparkles size={18} /></span>
        <div><strong>Demo Insights — Not AI-Generated</strong><p>These fictional examples preview a future interface. No business dataset, analytics pipeline, or AI insight generator is connected.</p></div>
        <span className="bi-demo-tag">PREVIEW</span>
      </div>
      <div className="bi-insights-grid">
        {INSIGHT_COPY[industry].map((item) => (
          <article className="bi-insight-card" key={item.title}>
            <div className="bi-insight-top">
              <span className={`bi-insight-kind bi-insight-kind--${item.tone}`}>{item.type}</span>
              <span className="bi-insight-menu" aria-label="Demo insight">DEMO</span>
            </div>
            <h2>{item.title}</h2>
            <p>{item.summary}</p>
            <div className="bi-insight-evidence"><ShieldCheck size={14} /><span>{item.evidence}</span></div>
            <div className="bi-insight-action"><Lightbulb size={15} /><span><strong>Future action</strong>{item.action}</span></div>
            <div className="bi-insight-footer"><span>{item.confidence}</span><span className="bi-confidence"><i />Fictional</span></div>
          </article>
        ))}
      </div>
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel title="Forecasting workspace" subtitle="Planned · not connected to a forecasting model">
          <div className="bi-empty-state bi-forecast-placeholder">
            <div className="bi-empty-icon"><TrendingUp size={21} /></div>
            <strong>Forecasts will appear here</strong>
            <p>No projection is calculated. Connect historical, validated data and an evaluated forecasting pipeline in a future phase.</p>
            <span className="bi-planned-pill"><Clock3 size={13} /> Planned</span>
          </div>
        </Panel>
        <Panel title="Scenario comparison" subtitle="Illustrative design placeholder">
          <div className="bi-scenario-placeholder">
            <div><span>Baseline</span><i style={{ width: "64%" }} /></div>
            <div><span>Scenario A</span><i style={{ width: "78%" }} /></div>
            <div><span>Scenario B</span><i style={{ width: "52%" }} /></div>
            <p>Bars are decorative placeholders, not computed business forecasts.</p>
          </div>
        </Panel>
      </div>
    </>
  );
}

function DataAndDocuments() {
  const {
    industry,
    activeDatasets,
    setActiveDataset,
    setIndustry,
    setRange,
  } = useDashboardPreferences();
  const [datasets, setDatasets] = useState<DatasetMetadata[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<DatasetPreview | null>(null);
  const [mappings, setMappings] = useState<Record<string, string>>({});
  const [duplicatePolicy, setDuplicatePolicy] = useState("reject");
  const [invalidPolicy, setInvalidPolicy] = useState("reject");
  const [replaceDatasetId, setReplaceDatasetId] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importProfile, setImportProfile] = useState<"both" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [importErrors, setImportErrors] = useState<Array<{ row: number; reason: string }>>([]);

  const loadDatasets = useCallback(async () => {
    try {
      const response = await fetch(`/api/datasets?profile=${industry}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      const result = (await response.json()) as DatasetMetadata[];
      setDatasets(result);
      for (const dataset of result) {
        if (dataset.active) setActiveDataset(dataset.profile, dataset.dataset_id);
      }
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load datasets.");
    }
  }, [industry, setActiveDataset]);

  useEffect(() => {
    let active = true;
    fetch(`/api/datasets?profile=${industry}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseMessage(response));
        return (await response.json()) as DatasetMetadata[];
      })
      .then((result) => {
        if (active) {
          setDatasets(result);
          for (const dataset of result) {
            if (dataset.active) setActiveDataset(dataset.profile, dataset.dataset_id);
          }
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not load datasets.");
        }
      });
    return () => {
      active = false;
    };
  }, [industry, setActiveDataset]);

  async function createPreview() {
    if (!selectedFile) return;
    setBusy(true);
    setError("");
    setNotice("");
    setImportErrors([]);
    setPreview(null);
    try {
      const form = new FormData();
      form.set("file", selectedFile);
      const response = await fetch("/api/datasets/preview", {
        method: "POST",
        body: form,
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      const result = (await response.json()) as DatasetPreview;
      setPreview(result);
      setMappings(
        Object.fromEntries(
          result.columns
            .filter((column) => column.suggested_role)
            .map((column) => [column.suggested_role as string, column.name]),
        ),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  }

  async function importPreview() {
    if (!preview || !selectedFile) return;
    setBusy(true);
    setError("");
    setNotice("");
    setImportErrors([]);
    try {
      const response = await fetch(
        replaceDatasetId
          ? `/api/datasets/${encodeURIComponent(replaceDatasetId)}`
          : "/api/datasets",
        {
        method: replaceDatasetId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preview_id: preview.preview_id,
          filename: preview.filename,
          profile: importProfile ?? industry,
          mappings,
          duplicate_policy: duplicatePolicy,
          invalid_policy: invalidPolicy,
          replace_dataset_id: replaceDatasetId || null,
          replace_existing: replaceExisting,
        }),
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      const result = (await response.json()) as
        | DatasetMetadata
        | {
            datasets: DatasetMetadata[];
            successful_rows: number;
            invalid_rows: number;
            duplicate_rows: number;
          };
      const importedDatasets = "datasets" in result ? result.datasets : [result];
      setImportErrors(importedDatasets.flatMap((dataset) => dataset.import_errors ?? []).slice(0, 20));
      for (const imported of importedDatasets) {
        const activation = await fetch(
          `/api/datasets/${encodeURIComponent(imported.dataset_id)}/activate`,
          { method: "POST" },
        );
        if (!activation.ok) throw new Error(await responseMessage(activation));
        setActiveDataset(imported.profile, imported.dataset_id);
      }
      setRange("all");
      setNotice(
        "datasets" in result
          ? `Imported ${result.successful_rows.toLocaleString()} valid rows across ${importedDatasets.map((dataset) => `${dataset.profile}: ${dataset.row_count.toLocaleString()}`).join(" and ")}. ${result.invalid_rows} invalid and ${result.duplicate_rows} duplicate rows.`
          : `${replaceDatasetId || replaceExisting ? "Replaced" : "Imported"} dataset with ${result.row_count.toLocaleString()} valid rows. ${result.invalid_rows} invalid, ${result.duplicate_rows} duplicate, and ${result.excluded_rows} other-profile rows reported.`
      );
      setPreview(null);
      setSelectedFile(null);
      setReplaceDatasetId("");
      setReplaceExisting(false);
      await loadDatasets();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  async function activateDataset(dataset: DatasetMetadata) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/datasets/${encodeURIComponent(dataset.dataset_id)}/activate`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      setActiveDataset(dataset.profile, dataset.dataset_id);
      setRange("all");
      setNotice(`${dataset.filename} is now the active dataset.`);
      await loadDatasets();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not activate dataset.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteDataset(dataset: DatasetMetadata) {
    if (!window.confirm(`Permanently delete ${dataset.filename} and its imported rows?`)) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/datasets/${encodeURIComponent(dataset.dataset_id)}`,
        { method: "DELETE" },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      if (activeDatasets[dataset.profile] === dataset.dataset_id) {
        setActiveDataset(dataset.profile, null);
      }
      setNotice(`${dataset.filename} and its imported records were deleted.`);
      await loadDatasets();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete dataset.");
    } finally {
      setBusy(false);
    }
  }

  const roles = [
    ["date", "Lead/event date (required)"],
    ["conversion_date", "Conversion date (optional)"],
    ["industry", "Industry (required for both-profile import)"],
    ["revenue", "Revenue"],
    ["spend", "Marketing cost / spend"],
    ["delivery_cost", "Delivery / procedure cost"],
    ["contribution", "Contribution"],
    ["calendar_year", "Source year"],
    ["calendar_month", "Source month"],
    ["status", "Lead stage / outcome"],
    ["converted", "Converted flag (0/1)"],
    ["qualified", "Qualified flag (0/1)"],
    ["contacted", "Contacted flag (0/1)"],
    ["source", "Lead source / channel"],
    ["campaign", "Campaign ID"],
    ["region", "Region"],
    ["service", "Service interest"],
    ["conversion_type", "Conversion type"],
    ["data_origin", "Data origin"],
    ["lead_score", "Lead score"],
    ["lead_id", "Lead ID"],
    ["customer_id", "Customer/client ID"],
    ["consultation_booked", "Consultations / meetings booked (0/1)"],
    ["consultation_completed", "Consultations / meetings completed (0/1)"],
    ["surgery_booked", "Surgeries booked (0/1)"],
    ["surgery_completed", "Surgeries completed (0/1)"],
    ["cancelled", "Cancellations/no-shows (0/1)"],
    ["days_to_first_contact", "Days to first contact (optional)"],
  ] as const;

  return (
    <>
      <div className="bi-data-callout">
        <Database size={18} />
        <span>Imported dataset values are stored locally in SQLite and analysed deterministically. They are separate from synthetic demo data and PDF vector indexes.</span>
      </div>
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel title="Upload dataset" subtitle="CSV or XLSX · UTF-8 CSV · bounded local import">
          <div className="bi-data-source-card">
            <div className="bi-data-source-icon"><FileSpreadsheet size={22} /></div>
            <div className="bi-data-source-copy"><strong>Business data source</strong><span>Preview, map, validate and explicitly confirm before records are persisted.</span></div>
            <span className="bi-available-pill"><i />Local</span>
          </div>
          <div className="bi-form-stack bi-dataset-upload">
            <label>
              Dataset profile
              <select
                value={importProfile ?? industry}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === "both" || value === "marketing" || value === "clinic") {
                    if (value === "both") {
                      setImportProfile("both");
                      setReplaceDatasetId("");
                    } else {
                      setImportProfile(null);
                      setIndustry(value);
                    }
                  }
                }}
              >
                <option value="marketing">Marketing Agency</option>
                <option value="clinic">Hair Transplant Clinic</option>
                <option value="both">Split file into both profiles</option>
              </select>
            </label>
            <label>
              CSV or XLSX file
              <input
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(event) => {
                  setSelectedFile(event.target.files?.[0] ?? null);
                  setPreview(null);
                  setError("");
                }}
              />
            </label>
            <button type="button" className="bi-primary-link bi-button-link" disabled={!selectedFile || busy} onClick={() => void createPreview()}>
              <FileUp size={16} />{busy ? "Working…" : "Preview dataset"}
            </button>
            <small>Max 50 MB and 250,000 rows. For mixed historical files, choose “Split file into both profiles” and map Industry, Lead/event date, Revenue, Marketing cost, Lead stage or Converted flag, Source, and Campaign. Optional blank dates/counts remain blank; they are not rejected.</small>
          </div>
          {error && <p className="bi-data-error" role="alert">{error}</p>}
          {notice && <p className="bi-data-notice" role="status">{notice}</p>}
          {importErrors.length > 0 && (
            <div className="bi-data-error" role="status">
              <strong>Import validation details</strong>
              <ul>
                {importErrors.slice(0, 10).map((item) => (
                  <li key={`${item.row}-${item.reason}`}>Row {item.row}: {item.reason}</li>
                ))}
              </ul>
            </div>
          )}
          {preview && (
            <div className="bi-dataset-preview">
              <h3>Preview · {preview.filename}</h3>
              <p>{preview.row_count.toLocaleString()} rows detected · {preview.columns.length} columns · first {preview.sample_rows.length} rows shown</p>
              <div className="bi-map-grid">
                {roles.map(([role, label]) => (
                  <label key={role}>
                    {label}
                    <select
                      aria-label={label}
                      value={mappings[role] ?? ""}
                      onChange={(event) => setMappings((current) => {
                        const next = { ...current };
                        if (event.target.value) next[role] = event.target.value;
                        else delete next[role];
                        return next;
                      })}
                    >
                      <option value="">Not mapped</option>
                      {preview.columns.map((column) => (
                        <option key={column.name} value={column.name}>{column.name} · {column.inferred_type}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <div className="bi-table-scroll">
                <table>
                  <thead><tr>{preview.columns.map((column) => <th key={column.name}>{column.name}<small>{column.inferred_type}</small></th>)}</tr></thead>
                  <tbody>{preview.sample_rows.map((row, index) => <tr key={index}>{preview.columns.map((column) => <td key={column.name}>{row[column.name]}</td>)}</tr>)}</tbody>
                </table>
              </div>
              <div className="bi-map-grid bi-import-policies">
                <label>Duplicate rows<select value={duplicatePolicy} onChange={(event) => setDuplicatePolicy(event.target.value)}><option value="reject">Reject import if found</option><option value="skip">Skip and report</option><option value="keep">Keep duplicates and report</option></select></label>
                <label>Invalid rows<select value={invalidPolicy} onChange={(event) => setInvalidPolicy(event.target.value)}><option value="reject">Reject import if found</option><option value="skip">Skip and report</option></select></label>
              </div>
              {importProfile !== "both" && (
                <label className="bi-replace-control">
                  Replace existing dataset (optional)
                  <select value={replaceDatasetId} onChange={(event) => setReplaceDatasetId(event.target.value)}>
                    <option value="">Import as a separate dataset</option>
                    {datasets.map((dataset) => <option key={dataset.dataset_id} value={dataset.dataset_id}>{dataset.filename} · {dataset.row_count.toLocaleString()} rows</option>)}
                  </select>
                </label>
              )}
              {importProfile === "both" && (
                <label className="bi-checkbox-control">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(event) => setReplaceExisting(event.target.checked)}
                  />
                  Replace previous imports only when the uploaded file contents match exactly
                </label>
              )}
              <button type="button" className="bi-primary-link bi-button-link" disabled={!mappings.date || (importProfile === "both" && !mappings.industry) || busy} onClick={() => void importPreview()}>
                <Upload size={16} />{replaceDatasetId ? "Confirm replacement" : "Confirm import"}
              </button>
              <p className="bi-security-caption">Lead date must map to the actual YYYY-MM-DD date column, not the numeric year or month columns. Exact-file replacement is transactional. Optional conversion dates and contact-delay values may be blank. Invalid-row responses include representative source row numbers and reasons. Source rows and derived aggregates are not sent to Qwen automatically.</p>
            </div>
          )}
        </Panel>
        <Panel title="Document Assistant" subtitle="Existing PDF-grounded Q&A service">
          <div className="bi-rag-card">
            <span className="bi-rag-icon"><FileText size={21} /></span>
            <div><strong>Ask questions about your PDFs</strong><p>Upload documents, select sources, and view answers with backend-provided citations.</p></div>
            <span className="bi-available-pill"><i />Available</span>
          </div>
          <Link className="bi-primary-link" href="/assistant">
            Open Document Assistant <ArrowUpRight size={16} />
          </Link>
          <p className="bi-security-caption"><LockKeyhole size={13} />Local-only prototype · no organisation accounts or ownership controls</p>
        </Panel>
      </div>
      <Panel title="Imported datasets" subtitle="SQLite-persisted records · scoped to selected industry profile">
        {datasets.length === 0 ? (
          <div className="bi-empty-state"><div className="bi-empty-icon"><Database size={21} /></div><strong>No imported datasets for this profile</strong><p>Preview and import a CSV or XLSX dataset to connect real figures to the dashboard.</p></div>
        ) : (
          <div className="bi-dataset-list">
            {datasets.map((dataset) => {
              const active = activeDatasets[dataset.profile] === dataset.dataset_id;
              return (
                <article key={dataset.dataset_id} className="bi-dataset-item">
                  <span className="bi-data-source-icon"><FileSpreadsheet size={19} /></span>
                  <div className="bi-dataset-copy">
                    <strong>{dataset.filename}</strong>
                    <span>{dataset.profile === "clinic" ? "Hair Transplant Clinic" : "Marketing Agency"} · {dataset.row_count.toLocaleString()} valid records · {dataset.first_date ?? "no dates"} – {dataset.last_date ?? "no dates"}</span>
                    {(dataset.invalid_rows > 0 || dataset.duplicate_rows > 0 || (dataset.excluded_rows ?? 0) > 0) && <small>{dataset.invalid_rows} invalid · {dataset.duplicate_rows} duplicate · {dataset.excluded_rows ?? 0} other-profile rows excluded</small>}
                  </div>
                  {active ? <span className="bi-available-pill"><i />Active</span> : <button type="button" className="bi-small-action" disabled={busy} onClick={() => void activateDataset(dataset)}>Set active</button>}
                  <button type="button" className="bi-icon-button bi-dataset-delete" aria-label={`Delete ${dataset.filename}`} disabled={busy} onClick={() => void deleteDataset(dataset)}><Trash2 size={16} /></button>
                </article>
              );
            })}
          </div>
        )}
        {activeDatasets[industry] && (
          <a className="bi-primary-link bi-report-download" href={`/api/datasets/${encodeURIComponent(activeDatasets[industry] as string)}/export?group_by=month`}>
            <Download size={15} />Export monthly analytics CSV
          </a>
        )}
      </Panel>
      <Panel title="Dataset controls" subtitle="Active dataset affects the dashboard for the selected profile">
        <div className="bi-roadmap">
          {["CSV/XLSX validation", "SQLite persistence", "Deterministic metrics", "Qwen explanation"].map((item, index) => (
            <div key={item}><span className="bi-roadmap-number">0{index + 1}</span><strong>{item}</strong><span>{index < 3 ? "Available" : "On demand"}</span></div>
          ))}
        </div>
      </Panel>
    </>
  );
}

interface DatasetPreview {
  preview_id: string;
  filename: string;
  row_count: number;
  columns: Array<{ name: string; inferred_type: string; suggested_role: string | null }>;
  sample_rows: Array<Record<string, string>>;
}

interface DatasetMetadata {
  dataset_id: string;
  filename: string;
  profile: IndustryKey;
  row_count: number;
  invalid_rows: number;
  duplicate_rows: number;
  excluded_rows?: number;
  import_errors?: Array<{ row: number; reason: string }>;
  first_date: string | null;
  last_date: string | null;
  active: boolean;
}

async function responseMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      detail?: {
        message?: string;
        code?: string;
        errors?: Array<{ row: number; reason: string }>;
        error_count?: number;
      };
    };
    const detail = body.detail;
    if (!detail) return `Request failed (${response.status}).`;
    const samples = detail.errors
      ?.slice(0, 5)
      .map((error) => `row ${error.row}: ${error.reason}`)
      .join("; ");
    const more = detail.error_count && detail.error_count > (detail.errors?.length ?? 0)
      ? `; ${detail.error_count} total validation errors`
      : "";
    return `${detail.message ?? detail.code ?? `Request failed (${response.status}).`}${samples ? ` Examples: ${samples}${more}` : ""}`;
  } catch {
    return `Request failed (${response.status}).`;
  }
}

function Reports({ datasetId }: { datasetId?: string | null }) {
  const [reportType, setReportType] = useState("executive");
  const [frequency, setFrequency] = useState("monthly");
  return (
    <>
      <div className="bi-report-preview">
        <span className="bi-report-icon"><FileText size={23} /></span>
        <div><span className="bi-heading-overline">REPORT WORKSPACE</span><h2>Make performance easier to share.</h2><p>Configure a future report layout. No report file is currently generated.</p></div>
      </div>
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel title="Report configuration" subtitle="Frontend preferences only · not saved or scheduled">
          <div className="bi-form-stack">
            <label>Report layout<select value={reportType} onChange={(event) => setReportType(event.target.value)}><option value="executive">Executive summary</option><option value="performance">Performance detail</option><option value="acquisition">Acquisition overview</option></select></label>
            <label>Suggested cadence<select value={frequency} onChange={(event) => setFrequency(event.target.value)}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option></select></label>
            <div className="bi-report-selection"><CheckCircle2 size={16} /><span>{reportType === "executive" ? "Executive summary" : reportType === "performance" ? "Performance detail" : "Acquisition overview"} · {frequency} view</span></div>
            {datasetId ? (
              <a className="bi-primary-link bi-report-download" href={`/api/datasets/${encodeURIComponent(datasetId)}/export?group_by=month`}><Download size={15} />Download calculated monthly CSV</a>
            ) : (
              <button type="button" className="bi-disabled-button" disabled title="Activate an imported dataset to export calculated metrics"><FileText size={16} />Report export unavailable</button>
            )}
          </div>
        </Panel>
        <Panel title="Recent reports" subtitle="No reports generated">
          <div className="bi-empty-state">
            <div className="bi-empty-icon"><FileChartColumn size={21} /></div>
            <strong>No generated reports</strong>
            <p>Download is unavailable until the application can produce a report from verified data.</p>
            <span className="bi-planned-pill"><Clock3 size={13} />Planned</span>
          </div>
        </Panel>
      </div>
    </>
  );
}

interface DatasetAnalyticsResponse {
  dataset: {
    dataset_id: string;
    filename: string;
    profile: IndustryKey;
    mappings: Record<string, string>;
    first_date: string | null;
    last_date: string | null;
    row_count: number;
    invalid_rows: number;
    duplicate_rows: number;
  };
  filters: { start_date: string | null; end_date: string | null };
  group_by: string;
  totals: Record<string, number | null>;
  groups: Array<Record<string, string | number | null>>;
  metric_definitions: Record<string, string>;
}

function rangeStart(lastDate: string | null, range: DateRange): string | null {
  if (!lastDate || range === "all") return null;
  const months = range === "6m" ? 6 : range === "12m" ? 12 : range === "3y" ? 36 : 240;
  const [year, month] = lastDate.slice(0, 7).split("-").map(Number);
  const start = new Date(Date.UTC(year, month - months, 1));
  return `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function sumImportedGroups(
  groups: Array<Record<string, string | number | null>>,
): Record<string, number | null> {
  const total: Record<string, number | null> = {
    records: 0,
    revenue: null,
    spend: null,
    delivery_cost: null,
    contribution: null,
    converted: null,
    consultation_booked: null,
    consultation_completed: null,
    surgery_booked: null,
    surgery_completed: null,
    cancelled: null,
  };
  for (const key of ["revenue", "spend", "delivery_cost", "contribution", "converted", "consultation_booked", "consultation_completed", "surgery_booked", "surgery_completed", "cancelled"]) {
    if (groups.some((group) => group[key] !== null && group[key] !== undefined)) {
      total[key] = 0;
    }
  }
  for (const group of groups) {
    total.records = (total.records ?? 0) + Number(group.records ?? 0);
    for (const key of Object.keys(total).filter((name) => name !== "records")) {
      if (group[key] !== null && group[key] !== undefined) {
        total[key] = (total[key] ?? 0) + Number(group[key]);
      }
    }
  }
  return total;
}

type ImportedCurrencyCode = "GBP" | "USD" | "EUR" | null;

function formatImportedCurrency(
  value: number,
  compact = false,
  currencyCode: ImportedCurrencyCode,
): string {
  const options: Intl.NumberFormatOptions = {
    style: "currency",
    maximumFractionDigits: compact ? 1 : 2,
    notation: compact ? "compact" : "standard",
  };
  if (!currencyCode) {
    return new Intl.NumberFormat("en-GB", {
      maximumFractionDigits: compact ? 1 : 2,
      notation: compact ? "compact" : "standard",
    }).format(value);
  }
  return new Intl.NumberFormat(currencyCode === "GBP" ? "en-GB" : "en-US", {
    ...options,
    currency: currencyCode,
  }).format(value);
}

function ImportedDatasetViews({
  datasetId,
  industry,
  range,
  section,
}: {
  datasetId: string;
  industry: IndustryKey;
  range: DateRange;
  section: DashboardSection;
}) {
  const [monthly, setMonthly] = useState<DatasetAnalyticsResponse | null>(null);
  const [breakdown, setBreakdown] = useState<DatasetAnalyticsResponse | null>(null);
  const [groupBy, setGroupBy] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const base = await fetch(
          `/api/datasets/${encodeURIComponent(datasetId)}/analytics?group_by=month`,
          { cache: "no-store" },
        );
        if (!base.ok) throw new Error(await responseMessage(base));
        const all = (await base.json()) as DatasetAnalyticsResponse;
        const groupOptions = ["source", "campaign", "region", "service", "status"]
          .filter((name) => name in all.dataset.mappings);
        const resolvedGroupBy = groupOptions.includes(groupBy)
          ? groupBy
          : groupOptions[0] ?? "";
        if (!groupBy && resolvedGroupBy) {
          if (active) setGroupBy(resolvedGroupBy);
          return;
        }
        const start = rangeStart(all.dataset.last_date, range);
        const end = all.dataset.last_date;
        const monthlyQuery = new URLSearchParams({ group_by: "month" });
        const facetQuery = new URLSearchParams({ group_by: resolvedGroupBy || "year" });
        for (const query of [monthlyQuery, facetQuery]) {
          if (start) query.set("start_date", start);
          if (end) query.set("end_date", end);
        }
        if (selectedCategory && resolvedGroupBy) {
          monthlyQuery.set(
            "filters",
            JSON.stringify({ [resolvedGroupBy]: selectedCategory }),
          );
        }
        const [filteredResponse, breakdownResponse] = await Promise.all([
          fetch(
            `/api/datasets/${encodeURIComponent(datasetId)}/analytics?${monthlyQuery}`,
            { cache: "no-store" },
          ),
          fetch(
            `/api/datasets/${encodeURIComponent(datasetId)}/analytics?${facetQuery}`,
            { cache: "no-store" },
          ),
        ]);
        if (!filteredResponse.ok) throw new Error(await responseMessage(filteredResponse));
        if (!breakdownResponse.ok) throw new Error(await responseMessage(breakdownResponse));
        const filtered = (await filteredResponse.json()) as DatasetAnalyticsResponse;
        const grouped = (await breakdownResponse.json()) as DatasetAnalyticsResponse;
        if (active) {
          setMonthly(filtered);
          setBreakdown(grouped);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load analytics.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [datasetId, groupBy, range, selectedCategory]);

  if (loading) {
    return <div className="bi-empty-state" role="status"><strong>Loading imported analytics…</strong><p>Calculating aggregates from the active dataset.</p></div>;
  }
  if (error || !monthly || !breakdown) {
    return <div className="bi-data-error" role="alert">{error || "No analytics response was returned."}</div>;
  }

  const monthlyGroups = monthly.groups;
  const windowSize = range === "6m" ? 6 : range === "12m" ? 12 : range === "3y" ? 36 : range === "20y" ? 240 : monthlyGroups.length;
  const selectedGroups = monthlyGroups;
  const previousGroups = range === "all"
    ? []
    : monthlyGroups.slice(-windowSize * 2, -windowSize);
  const totals = sumImportedGroups(selectedGroups);
  const previous = sumImportedGroups(previousGroups);
  const mapped = new Set(Object.keys(monthly.dataset.mappings));
  const currencyCodes = new Set(
    ["revenue", "spend", "delivery_cost", "contribution"]
      .map((role) => monthly.dataset.mappings[role]?.match(/_(gbp|usd|eur)$/i)?.[1]?.toUpperCase())
      .filter((code): code is "GBP" | "USD" | "EUR" => code === "GBP" || code === "USD" || code === "EUR"),
  );
  const currencyCode: ImportedCurrencyCode =
    currencyCodes.size === 1 ? Array.from(currencyCodes)[0] : null;
  const hasRevenue = mapped.has("revenue");
  const hasSpend = mapped.has("spend");
  const hasConversion = mapped.has("converted") || mapped.has("status") || mapped.has("surgery_completed");
  const conversionRate =
    hasConversion && totals.records
      ? Number(totals.converted ?? 0) / Number(totals.records)
      : null;
  const costPerLead =
    hasSpend && totals.records
      ? Number(totals.spend ?? 0) / Number(totals.records)
      : null;
  const roas =
    hasRevenue && hasSpend && Number(totals.spend) !== 0
      ? Number(totals.revenue) / Number(totals.spend)
      : null;
  const points: MonthlyMetric[] = selectedGroups.map((group) => ({
    month: String(group.key),
    label: String(group.key),
    revenue: Number(group.revenue ?? 0),
    marketingSpend: Number(group.spend ?? 0),
    operatingCosts: 0,
    leads: Number(group.records ?? 0),
    qualifiedLeads: 0,
    acquiredCustomers: Number(group.converted ?? 0),
    activeCustomers: 0,
    retainedCustomers: 0,
    marketingAttributedRevenue: 0,
    consultationsBooked: Number(group.consultation_booked ?? 0),
    consultationsCompleted: Number(group.consultation_completed ?? 0),
    surgeriesBooked: Number(group.surgery_booked ?? 0),
    surgeriesCompleted: Number(group.surgery_completed ?? 0),
    appointmentCancellations: Number(group.cancelled ?? 0),
  }));
  const series = [
    ...(hasRevenue ? [{ key: "revenue" as const, label: "Revenue", color: "var(--bi-blue)" }] : []),
    ...(hasSpend ? [{ key: "marketingSpend" as const, label: "Mapped spend", color: "var(--bi-violet)" }] : []),
  ];
  const sourceRows: SourceRow[] = breakdown.groups.map((group) => ({
    name: String(group.key),
    leads: Number(group.records ?? 0),
    conversions: Number(group.converted ?? 0),
    revenue: Number(group.revenue ?? 0),
    spend: Number(group.spend ?? 0),
  }));
  const cards: Array<{ label: string; value: string; note: string }> = industry === "clinic"
    ? [
        { label: "Enquiries / records", value: formatNumber(Number(totals.records ?? 0)), note: "Imported rows in selected period" },
        { label: "Consultations booked", value: mapped.has("consultation_booked") ? formatNumber(Number(totals.consultation_booked ?? 0)) : "Unavailable", note: "Mapped dataset measure" },
        { label: "Consultations completed", value: mapped.has("consultation_completed") ? formatNumber(Number(totals.consultation_completed ?? 0)) : "Unavailable", note: "Mapped dataset measure" },
        { label: "Surgeries completed", value: mapped.has("surgery_completed") ? formatNumber(Number(totals.surgery_completed ?? 0)) : "Unavailable", note: "Operational measure only" },
        { label: "Revenue", value: hasRevenue ? formatImportedCurrency(Number(totals.revenue ?? 0), true, currencyCode) : "Unavailable", note: hasRevenue ? "Mapped revenue total" : "Map a revenue column to calculate" },
        { label: "Contribution", value: mapped.has("contribution") ? formatImportedCurrency(Number(totals.contribution ?? 0), true, currencyCode) : "Unavailable", note: "Mapped source contribution total" },
        { label: "Revenue / surgery", value: hasRevenue && mapped.has("surgery_completed") && Number(totals.surgery_completed) > 0 ? formatImportedCurrency(Number(totals.revenue) / Number(totals.surgery_completed), false, currencyCode) : "Unavailable", note: "Revenue divided by completed procedures" },
      ]
    : [
        { label: "Leads / records", value: formatNumber(Number(totals.records ?? 0)), note: "Imported rows in selected period" },
        { label: "Revenue", value: hasRevenue ? formatImportedCurrency(Number(totals.revenue ?? 0), true, currencyCode) : "Unavailable", note: hasRevenue ? "Mapped revenue total" : "Map a revenue column to calculate" },
        { label: "Campaign spend", value: hasSpend ? formatImportedCurrency(Number(totals.spend ?? 0), true, currencyCode) : "Unavailable", note: hasSpend ? "Mapped spend total" : "Map a spend column to calculate" },
        { label: "Contribution", value: mapped.has("contribution") ? formatImportedCurrency(Number(totals.contribution ?? 0), true, currencyCode) : "Unavailable", note: "Mapped source contribution total" },
        { label: "Conversion rate", value: conversionRate === null ? "Unavailable" : formatPercent(conversionRate), note: "Recognized outcomes / records" },
        { label: "Cost per lead", value: costPerLead === null ? "Unavailable" : formatImportedCurrency(costPerLead, false, currencyCode), note: "Mapped spend / records" },
        { label: "ROAS", value: roas === null ? "Unavailable" : `${roas.toFixed(2)}×`, note: "Revenue / mapped spend; not ROI" },
      ];

  return (
    <div className="bi-imported-dashboard">
      <div className="bi-imported-dataset-label">
        <Database size={15} />
        <span><strong>{monthly.dataset.filename}</strong> · {monthly.dataset.row_count.toLocaleString()} imported rows · {monthly.dataset.first_date ?? "no dates"} – {monthly.dataset.last_date ?? "no dates"}</span>
      </div>
      {monthly.dataset.invalid_rows > 0 || monthly.dataset.duplicate_rows > 0 ? (
        <p className="bi-data-error" role="note">Data quality warning: {monthly.dataset.invalid_rows} invalid rows and {monthly.dataset.duplicate_rows} duplicate rows were recorded during import.</p>
      ) : null}
      {section === "overview" || section === "leads" || section === "revenue" ? (
        <div className="bi-kpi-grid bi-imported-kpis">
          {cards.map((card) => <article className="bi-kpi-card" key={card.label}><span className="bi-kpi-label">{card.label}</span><strong className="bi-kpi-value">{card.value}</strong><span className="bi-kpi-foot">{card.note}</span></article>)}
        </div>
      ) : null}
      {section === "overview" || section === "analytics" || section === "revenue" ? (
        <Panel title="Imported historical metrics" subtitle="Deterministic monthly aggregates · source records remain in local SQLite">
          {series.length ? <TrendChart title="Imported dataset revenue and spend" points={points} series={series} currency={currencyCode !== null} currencyCode={currencyCode} area /> : <div className="bi-empty-state"><strong>No mapped numeric series</strong><p>Map revenue or marketing spend during import to chart those measures.</p></div>}
          <div className="bi-period-comparison">
            Current: {formatNumber(Number(totals.records ?? 0))} records · previous comparable period: {formatNumber(Number(previous.records ?? 0))}
          </div>
        </Panel>
      ) : null}
      {section === "overview" || section === "analytics" || section === "leads" ? (
        <Panel
          title={groupBy ? `Performance by ${groupBy}` : "Categorical breakdown"}
          subtitle="Calculated from the selected date range; no attribution assumptions are added"
          action={groupBy ? <label className="bi-group-control">Group by<select aria-label="Imported data grouping" value={groupBy} onChange={(event) => { setGroupBy(event.target.value); setSelectedCategory(""); }}>{["source", "campaign", "region", "service", "status"].filter((item) => item in monthly.dataset.mappings).map((item) => <option value={item} key={item}>{item}</option>)}</select></label> : undefined}
        >
          {!groupBy ? <p>No mapped categorical fields are available for grouping.</p> : (
            <>
              <label className="bi-group-control">Filter {groupBy}<select aria-label={`Filter ${groupBy}`} value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}><option value="">All values</option>{breakdown.groups.map((group) => <option key={String(group.key)} value={String(group.key)}>{String(group.key)}</option>)}</select></label>
              {sourceRows.length ? <SourceBars rows={sourceRows} title={`Imported ${groupBy} performance`} currencyCode={currencyCode} /> : <p>No values are available for this grouping.</p>}
            </>
          )}
        </Panel>
      ) : null}
      {section === "leads" && industry === "clinic" ? (
        <Panel title="Operational funnel fields" subtitle="Only source columns explicitly mapped at import are shown">
          <div className="bi-funnel-list">
            {[
              ["Consultations booked", "consultation_booked"],
              ["Consultations completed", "consultation_completed"],
              ["Surgeries booked", "surgery_booked"],
              ["Surgeries completed", "surgery_completed"],
            ].map(([label, key]) => <div key={key}><span>{label}</span><strong>{mapped.has(key) ? formatNumber(Number(totals[key] ?? 0)) : "Unavailable"}</strong></div>)}
          </div>
        </Panel>
      ) : null}
      {section === "overview" && (monthly.dataset.invalid_rows || monthly.dataset.duplicate_rows) ? (
        <p className="bi-security-caption">Import quality counters are preserved in SQLite; skipped invalid/duplicate rows were not silently treated as valid facts.</p>
      ) : null}
    </div>
  );
}

function ImportedDatasetInsights({ datasetId }: { datasetId: string }) {
  const [question, setQuestion] = useState("Summarize the selected dataset metrics and their limitations.");
  const [answer, setAnswer] = useState("");
  const [answerEvidence, setAnswerEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function ask() {
    setBusy(true);
    setError("");
    setAnswer("");
    try {
      const response = await fetch(
        `/api/datasets/${encodeURIComponent(datasetId)}/explain`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question }),
        },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      const result = (await response.json()) as {
        explanation: string | null;
        explanation_status: string;
        dataset_id: string;
        intent: string;
        filters: { start_date: string | null; end_date: string | null };
      };
      if (!result.explanation) {
        setError("Qwen did not return a citation-backed explanation. The deterministic aggregates remain available on the dashboard.");
      } else {
        setAnswer(result.explanation);
        setAnswerEvidence(
          `Dataset ${result.dataset_id} · ${result.intent} · ${result.filters.start_date ?? "all dates"} to ${result.filters.end_date ?? "latest"}`,
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Qwen explanation failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="bi-insights-callout"><span className="bi-insights-callout-icon"><Sparkles size={18} /></span><div><strong>Qwen explanation · aggregate evidence only</strong><p>Numeric results are calculated by the analytics service. Qwen may explain those aggregates but cannot execute queries or access individual records.</p></div></div>
      <Panel title="Ask about this dataset" subtitle="Read-only approved aggregate operations · no arbitrary SQL or code">
        <div className="bi-form-stack"><label>Question<input value={question} maxLength={1000} onChange={(event) => setQuestion(event.target.value)} /></label><button type="button" className="bi-primary-link bi-button-link" disabled={busy || !question.trim()} onClick={() => void ask()}><Sparkles size={15} />{busy ? "Generating…" : "Explain calculated metrics"}</button></div>
        {error && <p className="bi-data-error" role="alert">{error}</p>}
        {answer && <div className="bi-answer-card" role="status"><strong>Generated explanation</strong><p>{answer}</p><small>Evidence: {answerEvidence} · deterministic aggregate calculations · causality is not inferred.</small></div>}
      </Panel>
    </>
  );
}

function Settings({
  industry,
}: {
  industry: IndustryKey;
}) {
  const { setIndustry, theme, setTheme } = useDashboardPreferences();
  return (
    <>
      <div className="bi-content-grid bi-content-grid--equal">
        <Panel title="Organisation profile" subtitle="Profile selection changes synthetic labels and figures">
          <div className="bi-settings-profile-list">
            {(Object.values(INDUSTRIES) as IndustryProfile[]).map((profile) => (
              <button
                type="button"
                key={profile.key}
                className={`bi-settings-profile${industry === profile.key ? " is-selected" : ""}`}
                aria-pressed={industry === profile.key}
                onClick={() => setIndustry(profile.key)}
              >
                <span className="bi-settings-profile-icon">{profile.key === "clinic" ? <Scissors size={18} /> : <Megaphone size={18} />}</span>
                <span><strong>{profile.name}</strong><small>{profile.description}</small></span>
                {industry === profile.key && <CheckCircle2 size={17} className="bi-settings-check" />}
              </button>
            ))}
          </div>
          {industry === "clinic" && <p className="bi-settings-safety"><ShieldCheck size={14} />Clinic profile displays operational synthetic data only. No clinical advice is provided.</p>}
        </Panel>
        <Panel title="Appearance" subtitle="Saved in this browser only">
          <div className="bi-appearance-options">
            <button type="button" aria-pressed={theme === "dark"} className={theme === "dark" ? "is-selected" : ""} onClick={() => setTheme("dark")}><span className="bi-theme-swatch bi-theme-swatch--dark" /><strong>Dark</strong><small>Midnight navy</small></button>
            <button type="button" aria-pressed={theme === "light"} className={theme === "light" ? "is-selected" : ""} onClick={() => setTheme("light")}><span className="bi-theme-swatch bi-theme-swatch--light" /><strong>Light</strong><small>Soft neutral</small></button>
          </div>
          <div className="bi-settings-footnote"><ShieldCheck size={15} />Your profile and theme preferences stay in local browser storage.</div>
        </Panel>
      </div>
      <Panel title="Integrations" subtitle="Future connection points · nothing is connected">
        <div className="bi-integration-list">
          {["CSV & Excel import", "CRM and customer data", "Marketing platforms", "Clinic scheduling systems"].map((item) => (
            <div key={item}><span><Database size={16} />{item}</span><span className="bi-planned-pill">Planned</span></div>
          ))}
        </div>
      </Panel>
    </>
  );
}

export function DashboardViews({
  section,
  industry,
  points,
  totals,
  previousTotals,
  activeDatasetId,
  range,
}: {
  section: DashboardSection;
  industry: IndustryKey;
  points: MonthlyMetric[];
  totals: PeriodTotals;
  previousTotals: PeriodTotals;
  activeDatasetId: string | null;
  range: DateRange;
}) {
  if (
    activeDatasetId &&
    ["overview", "analytics", "leads", "revenue"].includes(section)
  ) {
    return (
      <ImportedDatasetViews
        datasetId={activeDatasetId}
        industry={industry}
        range={range}
        section={section}
      />
    );
  }
  switch (section) {
    case "overview":
      return <Overview industry={industry} points={points} totals={totals} previousTotals={previousTotals} />;
    case "analytics":
      return <Analytics industry={industry} points={points} totals={totals} />;
    case "leads":
      return <Leads industry={industry} totals={totals} />;
    case "revenue":
      return <Revenue industry={industry} points={points} totals={totals} />;
    case "insights":
      return <Insights industry={industry} datasetId={activeDatasetId} />;
    case "data":
      return <DataAndDocuments />;
    case "reports":
      return <Reports datasetId={activeDatasetId} />;
    case "settings":
      return <Settings industry={industry} />;
  }
}
