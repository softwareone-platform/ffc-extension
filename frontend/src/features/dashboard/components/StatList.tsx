export type StatListRow = {
  label: string;
  value: string;
  /** A short figure after the value, e.g. its share of the total. */
  note?: string;
  /** Sets the row apart as the sum of the list. */
  isTotal?: boolean;
};

export function StatList({ rows }: { rows: StatListRow[] }) {
  return (
    <dl className={"ffc-stat-list"}>
      {rows.map(({ label, value, note, isTotal }) => (
        <div
          key={label}
          className={`ffc-stat-list__row${isTotal ? " ffc-stat-list__row--total" : ""}`}
        >
          <dt className={"ffc-stat-list__label"}>{label}</dt>
          <dd className={"ffc-stat-list__value"}>{value}</dd>
          <dd className={"ffc-stat-list__note"}>{note}</dd>
        </div>
      ))}
    </dl>
  );
}
