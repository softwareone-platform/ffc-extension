import { useMemo } from "react";

interface Props<T> {
  readonly data: T[];
  readonly itemDate: (item: T) => string;
}

export function useDataSortedByDate<T>({ data, itemDate }: Readonly<Props<T>>) {
  const sortedData = useMemo(
    () =>
      [...data].sort((a, b) => new Date(itemDate(a)).getTime() - new Date(itemDate(b)).getTime()),
    [data, itemDate],
  );
  return { data: sortedData };
}
