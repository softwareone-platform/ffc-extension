import { renderHook } from "@testing-library/react";

import { http } from "@mpt-extension/sdk";

import { useActivitiesApi } from "./useActivitiesApi";

const httpMock = http as jest.MockedFunction<typeof http>;

describe("useActivitiesApi", () => {
  beforeEach(() => {
    httpMock.mockResolvedValue({ data: undefined } as unknown as ReturnType<typeof http>);
  });

  it("lists activities using the provided query", async () => {
    const { result } = renderHook(() => useActivitiesApi());

    await result.current.list({ toString: () => "limit=10" } as never);

    expect(httpMock).toHaveBeenCalledWith({
      method: "GET",
      url: "/ops/v1/activity-logs?limit=10",
    });
  });

  it("fetches an activity by id", async () => {
    const { result } = renderHook(() => useActivitiesApi());

    await result.current.get("act-1");

    expect(httpMock).toHaveBeenCalledWith({
      method: "GET",
      url: "/ops/v1/activity-logs/act-1",
    });
  });
});
