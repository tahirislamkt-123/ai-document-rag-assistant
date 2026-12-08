import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { DashboardProvider } from "@/components/dashboard/dashboard-provider";

function renderDashboard(
  section: "overview" | "analytics" | "data" | "insights" = "overview",
) {
  return render(
    <DashboardProvider>
      <DashboardShell section={section} />
    </DashboardProvider>,
  );
}

describe("business intelligence dashboard", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("switches industry and updates profile-specific KPI terminology", async () => {
    const user = userEvent.setup();
    renderDashboard();

    expect(screen.getByText("Total leads")).toBeInTheDocument();
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Industry profile" }),
      "clinic",
    );

    expect(await screen.findByText("Total enquiries")).toBeInTheDocument();
    expect(screen.getAllByText("Surgeries performed").length).toBeGreaterThan(1);
    expect(screen.getByRole("link", { name: "Patient journey" })).toHaveAttribute(
      "href",
      "/leads",
    );
  });

  it("applies the selected historical date range to visible chart data", async () => {
    const user = userEvent.setup();
    renderDashboard("analytics");

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Dashboard date range" }),
      "20y",
    );

    expect(await screen.findByText("240 monthly points")).toBeInTheDocument();
    expect(screen.getByText("2006–2025 monthly demo series")).toBeInTheDocument();
  });

  it("filters and sorts synthetic source rows", async () => {
    const user = userEvent.setup();
    renderDashboard();

    const table = screen.getByRole("table", {
      name: /synthetic campaign performance/i,
    });
    const search = screen.getByPlaceholderText("Search campaigns…");
    await user.type(search, "referral");

    expect(within(table).getByText("Client referral programme")).toBeInTheDocument();
    expect(within(table).queryByText("Always-on search")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "" } });
    await user.click(within(table).getByRole("button", { name: /Revenue/ }));
    expect(within(table).getByRole("columnheader", { name: /Revenue/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });

  it("switches theme and preserves direct access to the document assistant", async () => {
    const user = userEvent.setup();
    const { container, rerender } = renderDashboard();

    await user.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(container.querySelector(".bi-shell")).toHaveClass("bi-theme-light");

    rerender(
      <DashboardProvider>
        <DashboardShell section="data" />
      </DashboardProvider>,
    );
    expect(
      screen.getByRole("link", { name: /Open Document Assistant/ }),
    ).toHaveAttribute("href", "/assistant");
    expect(
      screen.getByText(/Preview, map, validate and explicitly confirm/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("CSV or XLSX file")).toHaveAttribute(
      "accept",
      expect.stringContaining(".xlsx"),
    );
  });

  it("supports keyboard dismissal of the responsive navigation", async () => {
    const user = userEvent.setup();
    const { container } = renderDashboard();
    const menuButton = screen.getByRole("button", { name: "Open navigation" });

    await user.click(menuButton);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    expect(container.querySelector(".bi-sidebar")).toHaveClass("is-open");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(menuButton).toHaveFocus();
  });

  it("previews, maps, confirms and activates an imported CSV dataset", async () => {
    const user = userEvent.setup();
    const dataset = {
      dataset_id: "a".repeat(32),
      filename: "synthetic-leads.csv",
      profile: "marketing",
      row_count: 2,
      invalid_rows: 0,
      duplicate_rows: 0,
      first_date: "2024-01-01",
      last_date: "2024-02-01",
      active: true,
    };
    let imported = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/datasets?")) {
        return new Response(JSON.stringify(imported ? [dataset] : []), { status: 200 });
      }
      if (url === "/api/datasets/preview") {
        return new Response(
          JSON.stringify({
            preview_id: "b".repeat(32),
            filename: dataset.filename,
            row_count: 2,
            columns: [
              { name: "date", inferred_type: "date", suggested_role: "date" },
              { name: "revenue", inferred_type: "number", suggested_role: "revenue" },
            ],
            sample_rows: [
              { date: "2024-01-01", revenue: "100" },
              { date: "2024-02-01", revenue: "200" },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/datasets" && init?.method === "POST") {
        imported = true;
        return new Response(JSON.stringify(dataset), { status: 201 });
      }
      if (url.endsWith("/activate") && init?.method === "POST") {
        return new Response(JSON.stringify(dataset), { status: 200 });
      }
      return new Response(JSON.stringify({ detail: { code: "unexpected_request" } }), {
        status: 500,
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderDashboard("data");

    await user.upload(
      screen.getByLabelText("CSV or XLSX file"),
      new File(["date,revenue\n2024-01-01,100"], dataset.filename, {
        type: "text/csv",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Preview dataset" }));
    expect(await screen.findByText("Preview · synthetic-leads.csv")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Lead/event date (required)" })).toHaveValue("date");

    await user.click(screen.getByRole("button", { name: "Confirm import" }));
    expect(await screen.findByText(/Imported dataset with 2 valid rows/)).toBeInTheDocument();
    expect(screen.getByText("synthetic-leads.csv")).toBeInTheDocument();
    expect(
      JSON.parse(window.localStorage.getItem("lattice-bi-preferences") ?? "{}"),
    ).toMatchObject({ activeDatasets: { marketing: dataset.dataset_id } });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/datasets",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("uses imported aggregates, GBP formatting, All Time, and selected industry datasets", async () => {
    const user = userEvent.setup();
    const marketingId = "c".repeat(32);
    const clinicId = "d".repeat(32);
    window.localStorage.setItem(
      "lattice-bi-preferences",
      JSON.stringify({
        industry: "marketing",
        range: "all",
        theme: "dark",
        activeDatasets: { marketing: marketingId, clinic: null },
      }),
    );
    const dataset = (profile: "marketing" | "clinic", datasetId: string) => ({
      dataset_id: datasetId,
      filename: "rag_business_leads_2006_2025_20000.csv",
      profile,
      mappings: {
        date: "lead_date",
        revenue: "revenue_gbp",
        spend: "marketing_cost_gbp",
        contribution: "contribution_gbp",
        converted: "converted_flag",
        source: "lead_source",
        campaign: "campaign_id",
        industry: "industry",
        status: "lead_stage",
      },
      first_date: "2006-01-02",
      last_date: "2025-12-28",
      row_count: 10000,
      invalid_rows: 0,
      duplicate_rows: 0,
      excluded_rows: 10000,
      active: true,
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/api/datasets") {
        return new Response(JSON.stringify([dataset("clinic", clinicId)]), { status: 200 });
      }
      const isClinic = url.pathname.includes(clinicId);
      const currentDataset = dataset(
        isClinic ? "clinic" : "marketing",
        isClinic ? clinicId : marketingId,
      );
      const groupBy = url.searchParams.get("group_by");
      const groups =
        groupBy === "month"
          ? [
              { key: "2006-01", records: 5, revenue: 500, spend: 50, contribution: 450, converted: 1 },
              { key: "2025-12", records: 5, revenue: 100, spend: 25, contribution: 75, converted: 0 },
            ]
          : [
              { key: "Search", records: 7, revenue: 400, spend: 30, contribution: 370, converted: 1 },
              { key: "Referral", records: 3, revenue: 200, spend: 45, contribution: 155, converted: 0 },
            ];
      return new Response(
        JSON.stringify({
          dataset: currentDataset,
          filters: { start_date: null, end_date: "2025-12-28" },
          group_by: groupBy,
          totals: { records: 10, revenue: 600, spend: 75, converted: 1 },
          groups,
          metric_definitions: {},
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    renderDashboard("overview");

    expect(await screen.findByText("rag_business_leads_2006_2025_20000.csv")).toBeInTheDocument();
    expect(await screen.findByText("Imported historical metrics")).toBeInTheDocument();
    expect(screen.getByText("£600")).toBeInTheDocument();
    expect(screen.queryByText("Synthetic profile")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Imported dataset revenue and spend" }),
    ).toHaveTextContent("£");
    expect(screen.getByRole("combobox", { name: "Dashboard date range" })).toHaveValue("all");
    expect(fetchMock.mock.calls.some(([input]) =>
      String(input).includes(`${marketingId}/analytics?group_by=month&end_date=2025-12-28`),
    )).toBe(true);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Industry profile" }),
      "clinic",
    );
    await waitFor(() => {
      expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain(
        "/api/datasets?profile=clinic",
      );
    });
    await waitFor(() => {
      expect(
        JSON.parse(window.localStorage.getItem("lattice-bi-preferences") ?? "{}")
          .activeDatasets.clinic,
      ).toBe(clinicId);
    });
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([input]) =>
        String(input).includes(`${clinicId}/analytics?group_by=month&end_date=2025-12-28`),
      )).toBe(true);
    });
  });

  it("reports row validation errors from an import response", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/datasets?")) {
        return new Response("[]", { status: 200 });
      }
      if (url === "/api/datasets/preview") {
        return new Response(JSON.stringify({
          preview_id: "e".repeat(32),
          filename: "invalid-date.csv",
          row_count: 1,
          columns: [
            { name: "month", inferred_type: "number", suggested_role: null },
            { name: "revenue_gbp", inferred_type: "number", suggested_role: "revenue" },
          ],
          sample_rows: [{ month: "5", revenue_gbp: "100.00" }],
        }), { status: 200 });
      }
      if (url === "/api/datasets" && init?.method === "POST") {
        return new Response(JSON.stringify({
          detail: {
            code: "invalid_rows_present",
            message: "Import stopped: 1 invalid row(s).",
            error_count: 1,
            errors: [{ row: 2, reason: "date must use ISO, YYYY/MM/DD, or US month/day format" }],
          },
        }), { status: 422 });
      }
      return new Response("[]", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderDashboard("data");
    await user.upload(
      screen.getByLabelText("CSV or XLSX file"),
      new File(["month,revenue_gbp\n5,100.00"], "invalid-date.csv", { type: "text/csv" }),
    );
    await user.click(screen.getByRole("button", { name: "Preview dataset" }));
    await user.selectOptions(
      await screen.findByRole("combobox", { name: "Lead/event date (required)" }),
      "month",
    );
    await user.click(screen.getByRole("button", { name: "Confirm import" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/row 2: date must use ISO/);
  });

  it("labels insight cards as demo content and persists profile preferences locally", async () => {
    const user = userEvent.setup();
    renderDashboard("overview");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Industry profile" }),
      "clinic",
    );
    expect(JSON.parse(window.localStorage.getItem("lattice-bi-preferences") ?? "{}"))
      .toMatchObject({ industry: "clinic" });

    renderDashboard("insights");
    expect(
      screen.getByText("Demo Insights — Not AI-Generated"),
    ).toBeInTheDocument();
    expect(screen.getByText("No projection is calculated. Connect historical, validated data and an evaluated forecasting pipeline in a future phase.")).toBeInTheDocument();
  });
});
