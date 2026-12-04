import { lazy } from "react";

import { Route, Routes } from "react-router-dom";

import { SEGMENTS } from "~features/activities/paths";
import { RouteGuard } from "~shared/components/RouteGuard";

import { ActivityDetailsContent } from "./details/DetailsContent";

const ActivityGrid = lazy(() =>
  import("~features/activities/list/ActivitiesGrid").then((m) => ({
    default: m.ActivityGrid,
  })),
);

const allowedRoles = ["admin"] as const;

export function ActivityLog() {
  return (
    <RouteGuard allowedRoles={allowedRoles}>
      <Routes>
        <Route index element={<ActivityGrid />} />
        <Route path={SEGMENTS.idParam} element={<ActivityDetailsContent />} />
      </Routes>
    </RouteGuard>
  );
}
