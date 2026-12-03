import { useMemo, useState } from "react";

import type { GridExportConfiguration } from "@swo/design-system/grid";

import { useFixedT } from "~shared/hooks/useFixedT";

import { CellTexts, toClipboardTable } from "./clipboardTable";

/** What the last copy did; `id` changes with every copy, so a notice can show again. */
export type CopyResult = { id: number; rows: number; isCopied: boolean };

// The portal's plug iframe has neither `allow-downloads` nor the `clipboard-write` policy, so
// a file download and `navigator.clipboard` are both blocked there. `execCommand` is not.
function copyText(text: string): boolean {
  const focused = document.activeElement;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    if (focused instanceof HTMLElement) focused.focus();
  }
}

/**
 * The grid's Export action as "copy for a spreadsheet": every row the grid's filters leave, in
 * its sort order, with the visible columns. The grid keeps the configuration it mounts with,
 * so `texts` is read once.
 */
export function useClipboardExport<T extends Record<string, unknown>>(texts?: CellTexts<T>) {
  const tExport = useFixedT("dashboard:export");
  const [result, setResult] = useState<CopyResult | null>(null);

  const exportConfiguration = useMemo(
    (): NonNullable<GridExportConfiguration<T>["export"]> => ({
      formats: [{ id: "clipboard", label: tExport("copy") }],
      handler: async ({ columns, readRows, signal }) => {
        const rows: T[] = [];
        for await (const chunk of readRows?.() ?? []) rows.push(...chunk);
        if (signal.aborted) return;

        const isCopied = copyText(toClipboardTable(columns, rows, texts));
        setResult((last) => ({ id: (last?.id ?? 0) + 1, rows: rows.length, isCopied }));
      },
    }),
    [tExport, texts],
  );

  return { exportConfiguration, result };
}
