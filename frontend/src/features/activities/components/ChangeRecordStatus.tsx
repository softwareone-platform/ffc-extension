import { ChipColor } from "@swo/design-system/chip";
import { StatusChip } from "@swo/mp-status-chip";

import { ChangeRecordRead } from "~api/ffc-api-model/types.gen";
import { useFixedT } from "~shared/hooks/useFixedT";

type ChangeRecordStatus = {
  label: ChangeRecordStatusLabel;
  type: ChipColor;
};

type ChangeRecordStatusLabel = "updated" | "created" | "deleted" | "unknown";

function getStatus(item: ChangeRecordRead): ChangeRecordStatus {
  if (item.before && item.after) {
    return {
      label: "updated",
      type: "primary",
    };
  }
  if (item.after && !item.before) {
    return {
      label: "created",
      type: "success",
    };
  }
  if (item.before && !item.after) {
    return {
      label: "deleted",
      type: "danger",
    };
  }
  return {
    label: "unknown",
    type: "gray",
  };
}

export function ChangeRecordStatus({ changeRecord }: { readonly changeRecord: ChangeRecordRead }) {
  const status = getStatus(changeRecord);
  const tStatus = useFixedT("changeRecord:status");

  return <StatusChip status={tStatus(status.label)} color={status.type} />;
}
