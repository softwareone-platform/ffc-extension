import { renderHook } from "@testing-library/react";

import { useDataSortedByDate } from "./useDataSortedByDate";

interface Item {
  readonly id: string;
  readonly at: string;
}

function sortItems(data: Item[]) {
  return renderHook(() => useDataSortedByDate<Item>({ data, itemDate: (item) => item.at })).result
    .current.data;
}

describe("useDataSortedByDate", () => {
  it("sorts items from oldest to newest by the extracted date", () => {
    const data = [
      { id: "b", at: "2026-02-01T10:00:00Z" },
      { id: "c", at: "2026-03-01T10:00:00Z" },
      { id: "a", at: "2026-01-01T10:00:00Z" },
    ];

    expect(sortItems(data).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("compares instants rather than strings across time zone offsets", () => {
    const data = [
      { id: "later", at: "2026-01-01T10:00:00Z" },
      { id: "earlier", at: "2026-01-01T11:00:00+02:00" },
    ];

    expect(sortItems(data).map(({ id }) => id)).toEqual(["earlier", "later"]);
  });

  it("does not mutate the input array", () => {
    const data = [
      { id: "b", at: "2026-02-01T10:00:00Z" },
      { id: "a", at: "2026-01-01T10:00:00Z" },
    ];

    sortItems(data);

    expect(data.map(({ id }) => id)).toEqual(["b", "a"]);
  });

  it("returns an empty list for empty input", () => {
    expect(sortItems([])).toEqual([]);
  });
});
