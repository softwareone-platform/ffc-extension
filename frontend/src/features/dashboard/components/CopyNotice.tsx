import { InlineNotification } from "@swo/design-system/notification";

import { useFixedT } from "~shared/hooks/useFixedT";

import type { CopyResult } from "./useClipboardExport";

/** Says what the grid's last copy did; nothing before the first one. */
export function CopyNotice({ result }: { result: CopyResult | null }) {
  const tExport = useFixedT("dashboard:export");

  if (!result) {
    return null;
  }

  return (
    <div className={"ffc-workspace__notice"}>
      {/* Keyed by the copy: the DS notification stays closed once the user closes it. */}
      <InlineNotification
        key={result.id}
        status={result.isCopied ? "success" : "error"}
        isToShowCloseButton
        messageText={
          result.isCopied ? tExport("copied", { count: result.rows }) : tExport("blocked")
        }
      />
    </div>
  );
}
