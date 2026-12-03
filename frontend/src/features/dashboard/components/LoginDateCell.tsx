import { GridCellSimple } from "@swo/design-system/grid";
import { NO_VALUE } from "@swo/design-system/utils";

import { GridCellDate } from "~shared/components/grid/GridCellDate";

/** A login's date and time; one dash for no login, where the date cell would stack two. */
export function LoginDateCell({ value }: { value: string | null }) {
  return value ? <GridCellDate value={value} /> : <GridCellSimple>{NO_VALUE}</GridCellSimple>;
}
