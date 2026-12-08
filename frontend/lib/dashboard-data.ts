export type IndustryKey = "marketing" | "clinic";
export type DateRange = "6m" | "12m" | "3y" | "20y" | "all";

export interface IndustryProfile {
  key: IndustryKey;
  name: string;
  shortName: string;
  description: string;
  customers: string;
  leadName: string;
  completedWork: string;
  sourceTitle: string;
  businessLabel: string;
}

export interface MonthlyMetric {
  month: string;
  label: string;
  revenue: number;
  marketingSpend: number;
  operatingCosts: number;
  leads: number;
  qualifiedLeads: number;
  acquiredCustomers: number;
  activeCustomers: number;
  retainedCustomers: number;
  marketingAttributedRevenue: number;
  consultationsBooked: number;
  consultationsCompleted: number;
  surgeriesBooked: number;
  surgeriesCompleted: number;
  appointmentCancellations: number;
}

export interface PeriodTotals {
  revenue: number;
  marketingSpend: number;
  operatingCosts: number;
  leads: number;
  qualifiedLeads: number;
  acquiredCustomers: number;
  activeCustomers: number;
  retainedCustomers: number;
  marketingAttributedRevenue: number;
  consultationsBooked: number;
  consultationsCompleted: number;
  surgeriesBooked: number;
  surgeriesCompleted: number;
  appointmentCancellations: number;
}

export interface SourceRow {
  name: string;
  leads: number;
  conversions: number;
  revenue: number;
  spend: number;
}

export const INDUSTRIES: Record<IndustryKey, IndustryProfile> = {
  marketing: {
    key: "marketing",
    name: "Marketing Agency",
    shortName: "Agency",
    description: "Growth and campaign performance",
    customers: "Clients",
    leadName: "Leads",
    completedWork: "Campaigns",
    sourceTitle: "Channel performance",
    businessLabel: "Marketing agency",
  },
  clinic: {
    key: "clinic",
    name: "Hair Transplant Clinic",
    shortName: "Clinic",
    description: "Enquiry and appointment operations",
    customers: "Patients",
    leadName: "Enquiries",
    completedWork: "Surgeries performed",
    sourceTitle: "Lead source performance",
    businessLabel: "Hair transplant clinic",
  },
};

export const DATE_RANGES: Array<{ value: DateRange; label: string }> = [
  { value: "6m", label: "Last 6 months" },
  { value: "12m", label: "Last 12 months" },
  { value: "3y", label: "Last 3 years" },
  { value: "20y", label: "Last 20 years" },
  { value: "all", label: "All Time" },
];

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function rounded(value: number): number {
  return Math.round(value);
}

function monthLabel(year: number, month: number): string {
  return `${MONTHS[month]} '${String(year).slice(-2)}`;
}

function createMarketingMonth(index: number, year: number, month: number) {
  const season = 1 + 0.1 * Math.sin((month / 12) * Math.PI * 2 - 0.7);
  const revenue = rounded((78500 + index * 480) * season);
  const marketingSpend = rounded((9200 + index * 52) * season);
  const operatingCosts = rounded(revenue * (0.57 + 0.015 * Math.sin(index)));
  const leads = rounded((260 + index * 1.15) * season);
  const qualifiedLeads = rounded(leads * 0.43);
  const acquiredCustomers = Math.max(1, rounded(qualifiedLeads * 0.19));
  const activeCustomers = 310 + index * 1.1;
  const retainedCustomers = rounded(
    activeCustomers * (0.87 + 0.018 * Math.sin(index / 8)),
  );

  return {
    month: `${year}-${String(month + 1).padStart(2, "0")}`,
    label: monthLabel(year, month),
    revenue,
    marketingSpend,
    operatingCosts,
    leads,
    qualifiedLeads,
    acquiredCustomers,
    activeCustomers,
    retainedCustomers,
    marketingAttributedRevenue: rounded(revenue * 0.62),
    consultationsBooked: 0,
    consultationsCompleted: 0,
    surgeriesBooked: 0,
    surgeriesCompleted: 0,
    appointmentCancellations: 0,
  };
}

function createClinicMonth(index: number, year: number, month: number) {
  const season = 1 + 0.08 * Math.sin((month / 12) * Math.PI * 2 + 0.4);
  const leads = rounded((142 + index * 0.72) * season);
  const qualifiedLeads = rounded(leads * 0.66);
  const consultationsBooked = rounded(leads * 0.34);
  const appointmentCancellations = rounded(consultationsBooked * 0.13);
  const consultationsCompleted = consultationsBooked - appointmentCancellations;
  const surgeriesBooked = rounded(consultationsCompleted * 0.24);
  const surgeriesCompleted = Math.max(
    0,
    surgeriesBooked - rounded(surgeriesBooked * 0.09),
  );
  const revenuePerSurgery = 5850 + index * 3;
  const revenue = surgeriesCompleted * revenuePerSurgery;
  const marketingSpend = rounded((leads * 74 + index * 10) * season);
  const operatingCosts = surgeriesCompleted * 2450;

  return {
    month: `${year}-${String(month + 1).padStart(2, "0")}`,
    label: monthLabel(year, month),
    revenue,
    marketingSpend,
    operatingCosts,
    leads,
    qualifiedLeads,
    acquiredCustomers: surgeriesCompleted,
    activeCustomers: 0,
    retainedCustomers: 0,
    marketingAttributedRevenue: rounded(revenue * 0.72),
    consultationsBooked,
    consultationsCompleted,
    surgeriesBooked,
    surgeriesCompleted,
    appointmentCancellations,
  };
}

export function getSyntheticHistory(
  industry: IndustryKey,
): MonthlyMetric[] {
  return Array.from({ length: 240 }, (_, index) => {
    const year = 2006 + Math.floor(index / 12);
    const month = index % 12;
    return industry === "marketing"
      ? createMarketingMonth(index, year, month)
      : createClinicMonth(index, year, month);
  });
}

export function rangeLength(range: DateRange): number {
  switch (range) {
    case "6m":
      return 6;
    case "12m":
      return 12;
    case "3y":
      return 36;
    case "20y":
    case "all":
      return 240;
  }
}

export function getPeriodData(
  history: MonthlyMetric[],
  range: DateRange,
): { current: MonthlyMetric[]; previous: MonthlyMetric[] } {
  const length = rangeLength(range);
  const current = history.slice(-length);
  const previous = length >= history.length
    ? []
    : history.slice(Math.max(0, history.length - 2 * length), -length);
  return { current, previous };
}

export function sumPeriod(points: MonthlyMetric[]): PeriodTotals {
  return points.reduce<PeriodTotals>(
    (totals, point) => {
      totals.revenue += point.revenue;
      totals.marketingSpend += point.marketingSpend;
      totals.operatingCosts += point.operatingCosts;
      totals.leads += point.leads;
      totals.qualifiedLeads += point.qualifiedLeads;
      totals.acquiredCustomers += point.acquiredCustomers;
      totals.activeCustomers += point.activeCustomers;
      totals.retainedCustomers += point.retainedCustomers;
      totals.marketingAttributedRevenue += point.marketingAttributedRevenue;
      totals.consultationsBooked += point.consultationsBooked;
      totals.consultationsCompleted += point.consultationsCompleted;
      totals.surgeriesBooked += point.surgeriesBooked;
      totals.surgeriesCompleted += point.surgeriesCompleted;
      totals.appointmentCancellations += point.appointmentCancellations;
      return totals;
    },
    {
      revenue: 0,
      marketingSpend: 0,
      operatingCosts: 0,
      leads: 0,
      qualifiedLeads: 0,
      acquiredCustomers: 0,
      activeCustomers: 0,
      retainedCustomers: 0,
      marketingAttributedRevenue: 0,
      consultationsBooked: 0,
      consultationsCompleted: 0,
      surgeriesBooked: 0,
      surgeriesCompleted: 0,
      appointmentCancellations: 0,
    },
  );
}

function distribute(total: number, shares: number[]): number[] {
  let allocated = 0;
  return shares.map((share, index) => {
    if (index === shares.length - 1) return total - allocated;
    const value = rounded(total * share);
    allocated += value;
    return value;
  });
}

export function getSourceRows(
  industry: IndustryKey,
  totals: PeriodTotals,
): SourceRow[] {
  const sources =
    industry === "marketing"
      ? [
          { name: "Paid search", lead: 0.31, conversion: 0.27, revenue: 0.29, spend: 0.36 },
          { name: "Organic", lead: 0.23, conversion: 0.26, revenue: 0.25, spend: 0.1 },
          { name: "Referral", lead: 0.19, conversion: 0.25, revenue: 0.24, spend: 0.08 },
          { name: "Paid social", lead: 0.17, conversion: 0.13, revenue: 0.14, spend: 0.31 },
          { name: "Email", lead: 0.1, conversion: 0.09, revenue: 0.08, spend: 0.15 },
        ]
      : [
          { name: "Paid search", lead: 0.34, conversion: 0.36, revenue: 0.37, spend: 0.41 },
          { name: "Organic search", lead: 0.25, conversion: 0.24, revenue: 0.23, spend: 0.12 },
          { name: "Patient referral", lead: 0.23, conversion: 0.29, revenue: 0.3, spend: 0.05 },
          { name: "Social", lead: 0.18, conversion: 0.11, revenue: 0.1, spend: 0.42 },
        ];

  const leadCounts = distribute(totals.leads, sources.map((source) => source.lead));
  const conversionCounts = distribute(
    totals.acquiredCustomers,
    sources.map((source) => source.conversion),
  );
  const revenues = distribute(
    totals.revenue,
    sources.map((source) => source.revenue),
  );
  const spends = distribute(
    totals.marketingSpend,
    sources.map((source) => source.spend),
  );

  return sources.map((source, index) => ({
    name: source.name,
    leads: leadCounts[index],
    conversions: conversionCounts[index],
    revenue: revenues[index],
    spend: spends[index],
  }));
}

export function getCampaignRows(totals: PeriodTotals): SourceRow[] {
  const campaigns = [
    { name: "Always-on search", lead: 0.29, conversion: 0.29, revenue: 0.3, spend: 0.36 },
    { name: "Client referral programme", lead: 0.19, conversion: 0.26, revenue: 0.25, spend: 0.08 },
    { name: "Paid social prospecting", lead: 0.18, conversion: 0.13, revenue: 0.13, spend: 0.3 },
    { name: "Brand awareness", lead: 0.2, conversion: 0.17, revenue: 0.18, spend: 0.16 },
    { name: "Lifecycle email", lead: 0.14, conversion: 0.15, revenue: 0.14, spend: 0.1 },
  ];
  const leads = distribute(totals.leads, campaigns.map((item) => item.lead));
  const conversions = distribute(
    totals.acquiredCustomers,
    campaigns.map((item) => item.conversion),
  );
  const revenues = distribute(totals.revenue, campaigns.map((item) => item.revenue));
  const spends = distribute(
    totals.marketingSpend,
    campaigns.map((item) => item.spend),
  );
  return campaigns.map((campaign, index) => ({
    name: campaign.name,
    leads: leads[index],
    conversions: conversions[index],
    revenue: revenues[index],
    spend: spends[index],
  }));
}

export function formatCurrency(value: number, compact = false): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: compact ? 1 : 0,
    notation: compact ? "compact" : "standard",
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function percentageChange(
  current: number,
  previous: number,
): number | null {
  if (previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}
