import ReactDiffViewer from "react-diff-viewer-continued";

import { useFixedT } from "~shared/hooks/useFixedT";

export function DiffViewer({ left, right }: { readonly left: unknown; readonly right: unknown }) {
  const tDiffViewer = useFixedT("diffViewer:properties");

  return (
    <ReactDiffViewer
      leftTitle={tDiffViewer("before")}
      rightTitle={tDiffViewer("after")}
      oldValue={JSON.stringify(left, null, 2)}
      newValue={JSON.stringify(right, null, 2)}
      splitView={true}
    />
  );
}

export default DiffViewer;
