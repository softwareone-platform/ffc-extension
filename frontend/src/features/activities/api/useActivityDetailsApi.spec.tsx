import { renderHook, waitFor } from "@testing-library/react";

import { createQueryClientWrapper, makeActivity } from "~test-utils";

import type { useActivitiesApi } from "./useActivitiesApi";
import { useActivityDetailsApi } from "./useActivityDetailsApi";

type ActivitiesApi = ReturnType<typeof useActivitiesApi>;

const mockGet = jest.fn() as jest.MockedFunction<ActivitiesApi["get"]>;

jest.mock("./useActivitiesApi", () => ({
  useActivitiesApi: () => ({ get: mockGet }),
}));

describe("useActivityDetailsApi", () => {
  it("does not fetch when activityId is undefined", () => {
    const { result } = renderHook(() => useActivityDetailsApi(undefined), {
      wrapper: createQueryClientWrapper(),
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("fetches the activity by id and selects the response data", async () => {
    const activity = makeActivity({ id: "act-1" });
    mockGet.mockResolvedValueOnce({ data: activity } as unknown as Awaited<
      ReturnType<ActivitiesApi["get"]>
    >);

    const { result } = renderHook(() => useActivityDetailsApi("act-1"), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGet).toHaveBeenCalledWith("act-1");
    expect(result.current.data).toBe(activity);
  });
});
