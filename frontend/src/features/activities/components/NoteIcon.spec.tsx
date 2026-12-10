import type { ComponentProps } from "react";

import { render } from "@testing-library/react";

import type { Icon } from "@swo/design-system/icon";

import { NoteIcon } from "./NoteIcon";

type MockIconProps = ComponentProps<typeof Icon>;

const mockIcon = jest.fn() as jest.MockedFunction<(props: MockIconProps) => void>;

jest.mock("@swo/design-system/icon", () => ({
  Icon: (props: MockIconProps) => {
    mockIcon(props);
    return <span data-testid="icon" />;
  },
}));

describe("NoteIcon", () => {
  it.each([
    ["info", "done", "var(--brand-primary)"],
    ["error", "release_alert", "var(--brand-danger)"],
  ] as const)("shows the '%s' note as a '%s' icon coloured %s", (type, name, color) => {
    render(<NoteIcon type={type} className="note-icon" />);

    expect(mockIcon).toHaveBeenCalledWith(
      expect.objectContaining({ name, color, size: 24, className: "note-icon" }),
    );
  });

  it("falls back to a grey 'help' icon for an unknown note type", () => {
    render(<NoteIcon type={"warning" as ComponentProps<typeof NoteIcon>["type"]} />);

    expect(mockIcon).toHaveBeenCalledWith(
      expect.objectContaining({ name: "help", color: "var(--grey-4)", size: 24 }),
    );
  });
});
