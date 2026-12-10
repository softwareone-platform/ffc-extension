import type { ComponentProps } from "react";

import type { List } from "@swo/design-system/list";

import type { NoteIcon } from "~features/activities/components/NoteIcon";
import type { CardSectionProps } from "~shared/components/CardSection";
import { mockDesignSystemAvatar } from "~test-utils/mocks/designSystemAvatar";
import { mockDesignSystemCard } from "~test-utils/mocks/designSystemCard";
import { mockDesignSystemText } from "~test-utils/mocks/designSystemText";
import { mockDesignSystemEntityReference } from "~test-utils/mocks/entityReference";
import { mockGridCellDate } from "~test-utils/mocks/gridCellDate";

export { mockEntityReference } from "~test-utils/mocks/entityReference";

type MockListProps = ComponentProps<typeof List>;
type MockNoteIconProps = ComponentProps<typeof NoteIcon>;

// Generic hook — left untyped (MockedFunction collapses generics to defaults).
export const mockUseListInMemory = jest.fn();
export const mockList = jest.fn() as jest.MockedFunction<(props: MockListProps) => void>;

jest.mock("@swo/design-system/avatar", () => mockDesignSystemAvatar);
jest.mock("@swo/design-system/card", () => mockDesignSystemCard);
jest.mock("@swo/design-system/entity-reference", () => mockDesignSystemEntityReference);
jest.mock("@swo/design-system/text", () => mockDesignSystemText);
jest.mock("~shared/components/grid/GridCellDate", () => mockGridCellDate);
jest.mock("~features/activities/components/NoteIcon", () => ({
  NoteIcon: ({ type }: MockNoteIconProps) => <span data-testid="note-icon">{type}</span>,
}));

jest.mock("~shared/components/CardSection", () => ({
  CardSection: ({ title, children }: CardSectionProps) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));

jest.mock("@swo/design-system/list", () => ({
  List: (props: MockListProps) => {
    mockList(props);
    return <div data-testid="list" />;
  },
  useListInMemory: (...args: unknown[]) => mockUseListInMemory(...args),
}));
