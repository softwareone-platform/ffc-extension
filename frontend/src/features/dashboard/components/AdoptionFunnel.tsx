import { formatCount } from "../formatCount";

export type FunnelStage = {
  label: string;
  value: number;
  /** A CSS colour for the band and its badge. */
  color: string;
  /** The text colour on the band and its badge: white, or dark where white would not read. */
  ink: "light" | "dark";
};

// Bands narrow by a fixed step rather than by their counts, so a stage only a few
// organizations reached still has room for its share.
const TOP_WIDTH = 100;
const SPOUT_WIDTH = 30;

const formatShare = (value: number, of: number) =>
  `${of > 0 ? ((value / of) * 100).toFixed(1) : "0.0"}%`;

export function AdoptionFunnel({ label, stages }: { label: string; stages: FunnelStage[] }) {
  const created = stages[0]?.value ?? 0;
  const step = (TOP_WIDTH - SPOUT_WIDTH) / Math.max(stages.length - 1, 1);

  return (
    <ol className={"ffc-funnel"} aria-label={label}>
      {stages.map((stage, index) => {
        const width = TOP_WIDTH - index * step;
        // Each band's lower edge is as wide as the next band; the last is a straight spout.
        const inset = index === stages.length - 1 ? 0 : (step / 2 / width) * 100;

        return (
          <li key={stage.label} className={`ffc-funnel__stage ffc-funnel__stage--${stage.ink}`}>
            <span className={"ffc-funnel__track"}>
              <span
                className={"ffc-funnel__band"}
                style={{
                  width: `${width}%`,
                  backgroundColor: stage.color,
                  clipPath: `polygon(0 0, 100% 0, ${100 - inset}% 100%, ${inset}% 100%)`,
                }}
              >
                {formatShare(stage.value, created)}
              </span>
            </span>
            <span className={"ffc-funnel__badge"} style={{ backgroundColor: stage.color }}>
              {index + 1}
            </span>
            <span className={"ffc-funnel__label"}>{stage.label}</span>
            <span className={"ffc-funnel__value"}>{formatCount(stage.value)}</span>
          </li>
        );
      })}
    </ol>
  );
}
