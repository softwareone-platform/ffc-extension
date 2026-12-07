import type { useFormatTime } from "~shared/hooks/useFormatTime";

type FormatTime = ReturnType<typeof useFormatTime>;

// Deterministic formatter so specs can assert which raw value was formatted.
export const mockFormatTime = jest.fn<ReturnType<FormatTime>, Parameters<FormatTime>>(
  (value) => `time(${String(value)})`,
);

export const mockFormatTimeModule = {
  useFormatTime: () => mockFormatTime,
};
