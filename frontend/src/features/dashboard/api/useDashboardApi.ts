import { useCallback, useMemo } from "react";

import { AxiosResponse } from "axios";

import { mockResponse } from "~shared/utils/mockResponse";

// Real-API swap seam. `mockResponse(json)` returns the same `AxiosResponse<T>` shape as
// `http<T>({ method: "GET", url })` from `@mpt-extension/sdk` (see useEntitlementsApi.tsx),
// so each getter body is a one-line swap:
//   mockResponse(buildAdoptionMetrics(filters), MOCK_DELAY_MS)
//     → http<AdoptionMetrics>({ method: "GET", url: `/ops/v1/dashboard/adoption?${qs(filters)}` })
// The getter signatures stay stable, so metricsQueries.ts and the tabs don't change. Until then
// every getter counts the same records, `mock/organizations.json`, narrowed by the sidebar's
// filters; delete the `mock/` folder with the swap.

import { DashboardFilters } from "../components/DashboardFiltersContext";
import { buildAccessMetrics } from "../mock/accessMetrics";
import { buildAdoptionMetrics } from "../mock/adoptionMetrics";
import { buildConsumptionMetrics } from "../mock/consumptionMetrics";
import { buildMaturityMetrics } from "../mock/maturityMetrics";
import { AccessMetrics, AdoptionMetrics, ConsumptionMetrics, MaturityMetrics } from "./model";

// 600 ms is slow enough that the dashboard loading overlay is visibly present on filter
// changes — demos the "fetching new data" affordance without feeling broken.
const MOCK_DELAY_MS = 600;

export function useDashboardApi() {
  const getAccessMetrics = useCallback(
    (filters: DashboardFilters): Promise<AxiosResponse<AccessMetrics>> =>
      mockResponse(buildAccessMetrics(filters), MOCK_DELAY_MS),
    [],
  );

  const getAdoptionMetrics = useCallback(
    (filters: DashboardFilters): Promise<AxiosResponse<AdoptionMetrics>> =>
      mockResponse(buildAdoptionMetrics(filters), MOCK_DELAY_MS),
    [],
  );

  const getConsumptionMetrics = useCallback(
    (filters: DashboardFilters): Promise<AxiosResponse<ConsumptionMetrics>> =>
      mockResponse(buildConsumptionMetrics(filters), MOCK_DELAY_MS),
    [],
  );

  const getMaturityMetrics = useCallback(
    (filters: DashboardFilters): Promise<AxiosResponse<MaturityMetrics>> =>
      mockResponse(buildMaturityMetrics(filters), MOCK_DELAY_MS),
    [],
  );

  return useMemo(
    () => ({ getAccessMetrics, getAdoptionMetrics, getConsumptionMetrics, getMaturityMetrics }),
    [getAccessMetrics, getAdoptionMetrics, getConsumptionMetrics, getMaturityMetrics],
  );
}
