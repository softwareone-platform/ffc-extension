import type { ComponentProps } from "react";

import { render } from "@testing-library/react";
import type ReactDiffViewer from "react-diff-viewer-continued";

import { DiffViewer } from "./DiffViewer";

type MockReactDiffViewerProps = ComponentProps<typeof ReactDiffViewer>;

const mockReactDiffViewer = jest.fn() as jest.MockedFunction<
  (props: MockReactDiffViewerProps) => void
>;

jest.mock("react-diff-viewer-continued", () => ({
  __esModule: true,
  default: (props: MockReactDiffViewerProps) => {
    mockReactDiffViewer(props);
    return <div data-testid="react-diff-viewer" />;
  },
}));

describe("DiffViewer", () => {
  it("compares the pretty-printed JSON of both sides in split view", () => {
    render(<DiffViewer left={{ name: "Before" }} right={{ name: "After" }} />);

    expect(mockReactDiffViewer).toHaveBeenCalledWith(
      expect.objectContaining({
        leftTitle: "before",
        rightTitle: "after",
        oldValue: '{\n  "name": "Before"\n}',
        newValue: '{\n  "name": "After"\n}',
        splitView: true,
      }),
    );
  });
});
