import ReactDiffViewer from "react-diff-viewer-continued";

import { useFixedT } from "~shared/hooks/useFixedT";

function toJson(value: unknown) {
  return value == null ? "" : JSON.stringify(value, null, 2);
}

export function DiffViewer({ left, right }: { readonly left: unknown; readonly right: unknown }) {
  const tDiffViewer = useFixedT("diffViewer:properties");

  return (
    <ReactDiffViewer
      leftTitle={tDiffViewer("before")}
      rightTitle={tDiffViewer("after")}
      oldValue={toJson(left)}
      newValue={toJson(right)}
      splitView={true}
    />
  );
}
