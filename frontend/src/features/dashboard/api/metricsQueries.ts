import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AxiosResponse } from "axios";

import { DashboardFilters, useDashboardFilters } from "../components/DashboardFiltersContext";
import { useDashboardApi } from "./useDashboardApi";

type DashboardApi = ReturnType<typeof useDashboardApi>;
type Fetcher<T> = (filters: DashboardFilters) => Promise<AxiosResponse<T>>;

function createMetricsQuery<T>(key: string, select: (api: DashboardApi) => Fetcher<T>) {
  return function useMetricsQuery() {
    const { filters } = useDashboardFilters();
    const fetcher = select(useDashboardApi());
    // The numbers follow one date range only, Created before Updated. Keyed on both, a change
    // to the other one would refetch the same numbers.
    const { created, updated } = filters.dates;
    const dates = created ? { created } : updated ? { updated } : {};
    const queried = { ...filters, dates };
    return useQuery({
      queryKey: ["Dashboard", key, queried] as const,
      queryFn: async () => (await fetcher(queried)).data,
      // Keep the previous payload rendered while the next one is in flight — prevents the
      // `if (!data) return null` guard in each tab from unmounting the whole panel grid
      // (amCharts restarts its load animation on remount) every time a filter changes.
      placeholderData: keepPreviousData,
    });
  };
}

export const useAdoptionMetricsApi = createMetricsQuery(
  "AdoptionMetrics",
  (api) => api.getAdoptionMetrics,
);
export const useConsumptionMetricsApi = createMetricsQuery(
  "ConsumptionMetrics",
  (api) => api.getConsumptionMetrics,
);
export const useMaturityMetricsApi = createMetricsQuery(
  "MaturityMetrics",
  (api) => api.getMaturityMetrics,
);
