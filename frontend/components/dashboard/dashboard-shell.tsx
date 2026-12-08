"use client";

import {
  Activity,
  BarChart3,
  BriefcaseBusiness,
  ChevronDown,
  CircleDollarSign,
  Database,
  FileChartColumn,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Settings2,
  Sparkles,
  Sun,
  UsersRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DATE_RANGES,
  getPeriodData,
  getSyntheticHistory,
  INDUSTRIES,
  sumPeriod,
  type DateRange,
  type IndustryKey,
} from "@/lib/dashboard-data";
import { useDashboardPreferences } from "./dashboard-provider";
import { DashboardViews } from "./dashboard-views";

export type DashboardSection =
  | "overview"
  | "analytics"
  | "leads"
  | "revenue"
  | "insights"
  | "data"
  | "reports"
  | "settings";

const BASE_NAVIGATION = [
  { section: "overview", label: "Executive overview", icon: LayoutDashboard },
  { section: "analytics", label: "Advanced analytics", icon: BarChart3 },
  { section: "leads", label: "Lead intelligence", icon: UsersRound },
  { section: "revenue", label: "Revenue & profitability", icon: CircleDollarSign },
  { section: "insights", label: "AI insights", icon: Sparkles, badge: "DEMO" },
  { section: "data", label: "Data & documents", icon: Database },
  { section: "reports", label: "Reports", icon: FileChartColumn },
  { section: "settings", label: "Settings", icon: Settings2 },
] as const;

const SECTION_TITLES: Record<DashboardSection, { title: string; caption: string }> = {
  overview: {
    title: "Executive overview",
    caption: "A clear view of performance across your business.",
  },
  analytics: {
    title: "Advanced analytics",
    caption: "Explore historical trends and compare performance over time.",
  },
  leads: {
    title: "Lead intelligence",
    caption: "Understand how enquiries move through your conversion journey.",
  },
  revenue: {
    title: "Revenue & profitability",
    caption: "Review revenue, spend, and operating performance together.",
  },
  insights: {
    title: "AI insights",
    caption: "A preview of evidence-led analysis planned for connected data.",
  },
  data: {
    title: "Data & documents",
    caption: "Manage connected business sources and your document library.",
  },
  reports: {
    title: "Reports",
    caption: "Configure future reporting from verified business data.",
  },
  settings: {
    title: "Workspace settings",
    caption: "Choose an industry profile and dashboard display preferences.",
  },
};

function isIndustryKey(value: string): value is IndustryKey {
  return value === "marketing" || value === "clinic";
}

function isDateRange(value: string): value is DateRange {
  return value === "6m" || value === "12m" || value === "3y" || value === "20y" || value === "all";
}

function NavigationLink({
  href,
  label,
  icon: Icon,
  active,
  badge,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  active: boolean;
  badge?: string;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      className={`bi-nav-link${active ? " is-active" : ""}`}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
    >
      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
      <span>{label}</span>
      {badge && <small>{badge}</small>}
    </Link>
  );
}

export function DashboardShell({ section }: { section: DashboardSection }) {
  const {
    industry,
    setIndustry,
    range,
    setRange,
    theme,
    setTheme,
    activeDatasets,
    setActiveDataset,
  } =
    useDashboardPreferences();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [industryLoadError, setIndustryLoadError] = useState("");
  const menuButton = useRef<HTMLButtonElement>(null);
  const profile = INDUSTRIES[industry];
  const activeDatasetId = activeDatasets[industry];
  const navigation = useMemo(
    () =>
      BASE_NAVIGATION.map((item) =>
        item.section === "leads"
          ? {
              ...item,
              label:
                industry === "clinic" ? "Patient journey" : "Lead intelligence",
            }
          : item,
      ),
    [industry],
  );
  const history = useMemo(() => getSyntheticHistory(industry), [industry]);
  const periods = useMemo(() => getPeriodData(history, range), [history, range]);
  const current = sumPeriod(periods.current);
  const previous = sumPeriod(periods.previous);
  const page = SECTION_TITLES[section];

  useEffect(() => {
    if (!sidebarOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        menuButton.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sidebarOpen]);

  async function updateIndustry(value: string) {
    if (!isIndustryKey(value)) return;
    setIndustryLoadError("");
    if (!activeDatasets[value]) {
      try {
        const response = await fetch(`/api/datasets?profile=${value}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(`Could not load active ${INDUSTRIES[value].businessLabel} dataset.`);
        }
        const datasets = (await response.json()) as Array<{
          dataset_id: string;
          profile: IndustryKey;
          active: boolean;
        }>;
        const activeDataset = datasets.find(
          (dataset) => dataset.profile === value && dataset.active,
        );
        setActiveDataset(value, activeDataset?.dataset_id ?? null);
      } catch (reason) {
        setIndustryLoadError(
          reason instanceof Error ? reason.message : "Could not load the selected profile dataset.",
        );
      }
    }
    setIndustry(value);
  }

  function updateRange(value: string) {
    if (isDateRange(value)) setRange(value);
  }

  return (
    <div className={`bi-shell${theme === "light" ? " bi-theme-light" : ""}`}>
      {sidebarOpen && (
        <button
          className="bi-sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        id="dashboard-sidebar"
        className={`bi-sidebar${sidebarOpen ? " is-open" : ""}`}
      >
        <div className="bi-brand-row">
          <div className="bi-brand-mark" aria-hidden="true">
            <Activity size={19} />
          </div>
          <div className="bi-brand-copy">
            <span className="bi-brand-name">northstar</span>
            <span className="bi-brand-caption">INTELLIGENCE</span>
          </div>
          <button
            type="button"
            className="bi-icon-button bi-mobile-close"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="bi-workspace-label">WORKSPACE</div>
        <label className="bi-profile-select">
          <BriefcaseBusiness size={16} aria-hidden="true" />
          <span className="bi-visually-hidden">Industry profile</span>
          <select
            aria-label="Industry profile"
            value={industry}
            onChange={(event) => void updateIndustry(event.target.value)}
          >
            <option value="marketing">Marketing Agency</option>
            <option value="clinic">Hair Transplant Clinic</option>
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </label>

        <div className="bi-nav-heading">ANALYSE</div>
        <nav className="bi-navigation" aria-label="Main navigation">
          {navigation.slice(0, 5).map((item) => (
            <NavigationLink
              key={item.section}
              href={`/${item.section}`}
              label={item.label}
              icon={item.icon}
              active={section === item.section}
              badge={"badge" in item ? item.badge : undefined}
              onNavigate={() => setSidebarOpen(false)}
            />
          ))}
        </nav>

        <div className="bi-nav-heading bi-nav-heading--space">WORKSPACE</div>
        <nav className="bi-navigation" aria-label="Workspace navigation">
          {navigation.slice(5).map((item) => (
            <NavigationLink
              key={item.section}
              href={`/${item.section}`}
              label={item.label}
              icon={item.icon}
              active={section === item.section}
              onNavigate={() => setSidebarOpen(false)}
            />
          ))}
        </nav>

        <div className="bi-sidebar-bottom">
          <div className="bi-demo-card">
            <span className="bi-demo-pulse" aria-hidden="true" />
            <div>
              <strong>{activeDatasetId ? "Imported dataset active" : "Synthetic demo workspace"}</strong>
              <span>{activeDatasetId ? "Showing stored dataset aggregates" : "No imported dataset selected"}</span>
            </div>
          </div>
          <button
            type="button"
            className="bi-theme-toggle"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            <span>{theme === "dark" ? "Light appearance" : "Dark appearance"}</span>
            <span className="bi-theme-indicator" />
          </button>
          <div className="bi-user-row">
            <div className="bi-avatar" aria-hidden="true">NS</div>
            <div className="bi-user-copy">
              <strong>Northstar Demo</strong>
              <span>Workspace owner</span>
            </div>
          </div>
        </div>
      </aside>

      <div className="bi-main">
        <header className="bi-topbar">
          <div className="bi-topbar-left">
            <button
              ref={menuButton}
              type="button"
              className="bi-icon-button bi-mobile-menu"
              aria-label="Open navigation"
              aria-controls="dashboard-sidebar"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={19} />
            </button>
            <div className="bi-breadcrumb">
              <span>Workspace</span>
              <span className="bi-breadcrumb-slash">/</span>
              <strong>{page.title}</strong>
            </div>
          </div>
          <div className="bi-topbar-actions">
            <label className="bi-range-control">
              <span className="bi-visually-hidden">Dashboard date range</span>
              <select
                aria-label="Dashboard date range"
                value={range}
                onChange={(event) => updateRange(event.target.value)}
              >
                {DATE_RANGES.map((option) => (
                  <option value={option.value} key={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </label>
            <span className="bi-demo-status">
              <i aria-hidden="true" />
              {activeDatasetId ? "Imported data" : "Demo data"}
            </span>
            <Link href="/data" className="bi-topbar-search">
              <Search size={16} />
              <span>Data sources</span>
            </Link>
          </div>
        </header>

        <main className="bi-content">
          {industryLoadError && (
            <p className="bi-data-error" role="alert">{industryLoadError}</p>
          )}
          <div className="bi-page-heading">
            <div>
              <div className="bi-heading-overline">
                <span>{profile.businessLabel}</span>
                <span className="bi-overline-dot" />
                <span>{activeDatasetId ? "Imported dataset" : "Synthetic profile"}</span>
              </div>
              <h1>{page.title}</h1>
              <p>{page.caption}</p>
            </div>
            <div className="bi-period-chip">
              <span className="bi-period-dot" aria-hidden="true" />
              {activeDatasetId ? "Historical dataset selected" : `${periods.current.length} monthly points`}
            </div>
          </div>
          <div className={`bi-demo-banner${activeDatasetId ? " bi-imported-banner" : ""}`} role="note">
            {activeDatasetId ? <Database size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
            <span>
              {activeDatasetId ? (
                <><strong>Imported dataset</strong> · Values below are calculated from the active local dataset; unsupported measures are marked unavailable.</>
              ) : (
                <><strong>Demo workspace</strong> · All figures and findings are fictional and synthetic — not connected to live company or patient data.</>
              )}
            </span>
          </div>
          <DashboardViews
            section={section}
            industry={industry}
            points={periods.current}
            totals={current}
            previousTotals={previous}
            activeDatasetId={activeDatasetId}
            range={range}
          />
          <footer className="bi-footer">
            <span>Northstar Intelligence</span>
            <span>{activeDatasetId ? "Local dataset · calculated metrics" : "Frontend demo · synthetic data only"}</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
