"use client";

import {
  createContext,
  ReactNode,
  useContext,
  useMemo,
  useCallback,
  useSyncExternalStore,
} from "react";
import type { DateRange, IndustryKey } from "@/lib/dashboard-data";

type Theme = "dark" | "light";

interface StoredPreferences {
  industry: IndustryKey;
  range: DateRange;
  theme: Theme;
  activeDatasets: Record<IndustryKey, string | null>;
}

interface DashboardPreferences extends StoredPreferences {
  setIndustry: (industry: IndustryKey) => void;
  setRange: (range: DateRange) => void;
  setTheme: (theme: Theme) => void;
  setActiveDataset: (industry: IndustryKey, datasetId: string | null) => void;
}

const DashboardContext = createContext<DashboardPreferences | null>(null);
const STORAGE_KEY = "lattice-bi-preferences";
const DEFAULT_PREFERENCES: StoredPreferences = {
  industry: "marketing",
  range: "12m",
  theme: "dark",
  activeDatasets: { marketing: null, clinic: null },
};

let cachedPreferences: StoredPreferences | null = null;
let cachedStorageValue: string | null | undefined;
const subscribers = new Set<() => void>();

function isIndustryKey(value: unknown): value is IndustryKey {
  return value === "marketing" || value === "clinic";
}

function isDateRange(value: unknown): value is DateRange {
  return value === "6m" || value === "12m" || value === "3y" || value === "20y" || value === "all";
}

function loadPreferences(): StoredPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) return DEFAULT_PREFERENCES;
  try {
    const parsed: unknown = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object") return DEFAULT_PREFERENCES;
    const values = parsed as Record<string, unknown>;
    return {
      industry: isIndustryKey(values.industry)
        ? values.industry
        : DEFAULT_PREFERENCES.industry,
      range: isDateRange(values.range)
        ? values.range
        : DEFAULT_PREFERENCES.range,
      theme:
        values.theme === "light" || values.theme === "dark"
          ? values.theme
          : DEFAULT_PREFERENCES.theme,
      activeDatasets: {
        marketing:
          typeof values.activeDatasets === "object" &&
          values.activeDatasets !== null &&
          typeof (values.activeDatasets as Record<string, unknown>).marketing === "string" &&
          /^[a-f0-9]{32}$/.test(
            (values.activeDatasets as Record<string, string>).marketing,
          )
            ? (values.activeDatasets as Record<string, string>).marketing
            : null,
        clinic:
          typeof values.activeDatasets === "object" &&
          values.activeDatasets !== null &&
          typeof (values.activeDatasets as Record<string, unknown>).clinic === "string" &&
          /^[a-f0-9]{32}$/.test(
            (values.activeDatasets as Record<string, string>).clinic,
          )
            ? (values.activeDatasets as Record<string, string>).clinic
            : null,
      },
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function getSnapshot(): StoredPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved !== cachedStorageValue || cachedPreferences === null) {
    cachedStorageValue = saved;
    cachedPreferences = loadPreferences();
  }
  return cachedPreferences;
}

function subscribe(callback: () => void): () => void {
  subscribers.add(callback);
  function onStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEY || event.key === null) {
      cachedPreferences = null;
      callback();
    }
  }
  window.addEventListener("storage", onStorage);
  return () => {
    subscribers.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getServerSnapshot(): StoredPreferences {
  return DEFAULT_PREFERENCES;
}

function updatePreferences(update: Partial<StoredPreferences>) {
  const next = { ...getSnapshot(), ...update };
  cachedPreferences = next;
  cachedStorageValue = JSON.stringify(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, cachedStorageValue);
  } catch (error) {
    console.error("Could not save dashboard preferences", error);
  }
  subscribers.forEach((callback) => callback());
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const stored = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  const setIndustry = useCallback(
    (industry: IndustryKey) => updatePreferences({ industry }),
    [],
  );
  const setRange = useCallback(
    (range: DateRange) => updatePreferences({ range }),
    [],
  );
  const setTheme = useCallback(
    (theme: Theme) => updatePreferences({ theme }),
    [],
  );
  const setActiveDataset = useCallback(
    (industry: IndustryKey, datasetId: string | null) => {
      if (datasetId !== null && !/^[a-f0-9]{32}$/.test(datasetId)) return;
      updatePreferences({
        activeDatasets: {
          ...getSnapshot().activeDatasets,
          [industry]: datasetId,
        },
      });
    },
    [],
  );
  const value = useMemo(
    () => ({ ...stored, setIndustry, setRange, setTheme, setActiveDataset }),
    [stored, setIndustry, setRange, setTheme, setActiveDataset],
  );

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboardPreferences(): DashboardPreferences {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error(
      "useDashboardPreferences must be used inside DashboardProvider",
    );
  }
  return context;
}
