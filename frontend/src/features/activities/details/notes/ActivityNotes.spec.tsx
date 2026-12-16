import { render, screen } from "@testing-library/react";

import type { Row, UseListInMemoryHookModel } from "@swo/design-system/list";
import { NO_VALUE } from "@swo/design-system/utils";

import type { ActivityNoteRead } from "~api/ffc-api-model/types.gen";
import { makeActivity, makeActivityNote } from "~test-utils";

import { mockEntityReference, mockList, mockUseListInMemory } from "./ActivityNotes.spec.mocks";

import { ActivityNotes } from "./ActivityNotes";

type NotesListConfig = UseListInMemoryHookModel<ActivityNoteRead>;

const LIST_PROPS = { data: [], reset: jest.fn() };

function latestListConfig(): NotesListConfig {
  return mockUseListInMemory.mock.lastCall![0] as NotesListConfig;
}

function renderNoteCell(name: string, note: ActivityNoteRead) {
  render(<ActivityNotes activity={makeActivity({ notes: [note] })} />);
  const column = latestListConfig().columns.find((col) => col.name === name)!;
  const row: Row<ActivityNoteRead> = { data: note, selected: false };
  return render(<>{column.cell!(row, null)}</>);
}

describe("ActivityNotes", () => {
  beforeEach(() => {
    mockUseListInMemory.mockReturnValue(LIST_PROPS);
  });

  it.each([
    ["missing", undefined],
    ["empty", []],
  ])("renders nothing when the activity notes are %s", (_, notes) => {
    render(<ActivityNotes activity={makeActivity({ notes })} />);

    expect(screen.queryByTestId("card")).not.toBeInTheDocument();
    expect(latestListConfig().inputData).toEqual([]);
  });

  it("renders the notes card with title, description and list", () => {
    render(<ActivityNotes activity={makeActivity({ notes: [makeActivityNote()] })} />);

    expect(screen.getByRole("heading")).toHaveTextContent("title");
    expect(screen.getByTestId("card")).toHaveTextContent("description");
    expect(screen.getByTestId("list")).toBeInTheDocument();
  });

  it("feeds the activity notes into the in-memory list", () => {
    const notes = [makeActivityNote(), makeActivityNote({ message: "Completed." })];

    render(<ActivityNotes activity={makeActivity({ notes })} />);

    expect(latestListConfig().inputData).toEqual(notes);
    expect(latestListConfig().columns.map(({ name }) => name)).toEqual([
      "recorded_at",
      "recorded_by",
      "message",
    ]);
  });

  it("feeds the notes into the list from oldest to newest", () => {
    const newest = makeActivityNote({
      events: { recorded: { at: "2026-03-01T10:00:00Z", by: null } },
    });
    const oldest = makeActivityNote({
      events: { recorded: { at: "2026-01-01T10:00:00Z", by: null } },
    });

    render(<ActivityNotes activity={makeActivity({ notes: [newest, oldest] })} />);

    expect(latestListConfig().inputData).toEqual([oldest, newest]);
  });

  it("renders the list headless and without filters or selection", () => {
    render(<ActivityNotes activity={makeActivity({ notes: [makeActivityNote()] })} />);

    expect(mockList.mock.lastCall![0]).toEqual(
      expect.objectContaining({
        ...LIST_PROPS,
        trackBy: "message",
        showFilterBar: false,
        showColumnHeader: false,
        selectedRows: [],
      }),
    );
  });

  describe("columns", () => {
    it("renders the recorded time as a date cell", () => {
      renderNoteCell("recorded_at", makeActivityNote());

      expect(screen.getByTestId("grid-cell-date")).toHaveTextContent("2026-01-15T10:00:00Z");
    });

    it("renders the recording actor with a jdenticon avatar from its id", () => {
      renderNoteCell("recorded_by", makeActivityNote());

      expect(mockEntityReference.mock.lastCall![0]).toEqual(
        expect.objectContaining({ primaryContent: "Jane Doe", secondaryContent: "usr-1" }),
      );
      expect(screen.getByTestId("avatar")).toHaveTextContent("usr-1");
    });

    it("falls back to NO_VALUE when the note has no actor", () => {
      renderNoteCell(
        "recorded_by",
        makeActivityNote({ events: { recorded: { at: "x", by: null } } }),
      );

      expect(screen.queryByTestId("entity-reference")).not.toBeInTheDocument();
      expect(document.body).toHaveTextContent(NO_VALUE);
    });

    it.each(["info", "error"] as const)(
      "renders the note message with a '%s' note icon",
      (type) => {
        renderNoteCell(
          "message",
          makeActivityNote({ message: "Password reset email sent.", type }),
        );

        expect(screen.getByTestId("note-icon")).toHaveTextContent(type);
        expect(document.body).toHaveTextContent("Password reset email sent.");
      },
    );
  });
});
