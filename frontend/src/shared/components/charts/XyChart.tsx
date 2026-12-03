import { useLayoutEffect, useRef } from "react";

import * as am5 from "@amcharts/amcharts5";
import * as am5xy from "@amcharts/amcharts5/xy";

import { createChartRoot } from "./chartTheme";

// Monthly rows key the category as an ISO 8601 UTC month start (`2025-01-01T00:00:00Z`).
// Formatting in UTC keeps that month start from rendering as the previous month in negative
// UTC offsets.
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T/;
const AXIS_DATE_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const TOOLTIP_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

// Extra field written onto every row so tooltips can show the formatted category via a
// `{categoryLabel}` placeholder (amCharts resolves placeholders against the row's data context).
const CATEGORY_LABEL_FIELD = "categoryLabel";

// A default built in the parameter list would be a new array each render and rebuild the chart.
const NO_SERIES: XySeriesDef[] = [];

// With a lower pane, the main one keeps this share of the plot height.
const MAIN_PANE_PERCENT = 55;
const PANE_GAP = 16;

/** Formats ISO datetime categories (`"Jan"` / `"Jan 2025"`); other categories pass through. */
function formatCategory(value: unknown, format: Intl.DateTimeFormat): string {
  if (typeof value === "string" && ISO_DATETIME.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return format.format(date);
    }
  }
  return value == null ? "" : String(value);
}

export type XySeriesKind = "line" | "area" | "column";

export type XySeriesDef = {
  field: string;
  name: string;
  color: number;
  kind: XySeriesKind;
};

export type XyChartRow = Record<string, string | number>;

export type XyChartProps = {
  data: XyChartRow[];
  categoryField: string;
  series: XySeriesDef[];
  height?: number;
  /** Stack series on top of each other (stacked area / stacked column). */
  stacked?: boolean;
  /** Swap the axes so categories run down the side and bars grow rightwards. */
  horizontal?: boolean;
  /**
   * Series for a second, shorter pane under the main one: the same categories on their own
   * value scale, for values too small to read beside the main series. Vertical charts only.
   */
  lowerSeries?: XySeriesDef[];
};

type BuiltChart = {
  categoryAxis: am5xy.CategoryAxis<am5xy.AxisRenderer>;
  series: am5xy.XYSeries[];
};

export function XyChart({
  data,
  categoryField,
  series,
  height = 200,
  stacked = false,
  horizontal = false,
  lowerSeries = NO_SERIES,
}: XyChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const builtRef = useRef<BuiltChart | null>(null);

  // Built from the structural props only. `data` is deliberately not a dependency —
  // recreating the amCharts root on every data change is expensive and restarts the load
  // animation, so the effect below pushes new values into the existing series instead.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const root = createChartRoot(container);
    const chart = root.container.children.push(
      am5xy.XYChart.new(root, {
        panX: false,
        panY: false,
        wheelX: "none",
        wheelY: "none",
        paddingLeft: 0,
        paddingRight: 8,
        paddingTop: 8,
      }),
    );

    const categoryAxis = (horizontal ? chart.yAxes : chart.xAxes).push(
      am5xy.CategoryAxis.new(root, {
        categoryField,
        renderer: horizontal
          ? // Inversed so the first (largest) row renders at the top.
            am5xy.AxisRendererY.new(root, { minGridDistance: 16, inversed: true })
          : am5xy.AxisRendererX.new(root, { minGridDistance: 28 }),
      }),
    );
    const labelStyle = { fontSize: 10, fill: am5.color(0x6b7280) };
    categoryAxis.get("renderer").labels.template.setAll(labelStyle);

    function createValueAxis(paneSeries: XySeriesDef[]) {
      const axis = (horizontal ? chart.xAxes : chart.yAxes).push(
        am5xy.ValueAxis.new(root, {
          // A bar's length is its value: an axis that starts above zero misstates the ratios.
          min: paneSeries.some((item) => item.kind === "column") ? 0 : undefined,
          renderer: horizontal
            ? am5xy.AxisRendererX.new(root, {})
            : am5xy.AxisRendererY.new(root, {}),
        }),
      );
      axis.get("renderer").labels.template.setAll(labelStyle);
      return axis;
    }

    const valueAxis = createValueAxis(series);
    const lowerValueAxis =
      !horizontal && lowerSeries.length > 0 ? createValueAxis(lowerSeries) : undefined;
    if (lowerValueAxis) {
      // Stacks the two value axes down the left edge; amCharts lays them side by side otherwise.
      chart.leftAxesContainer.set("layout", root.verticalLayout);
      valueAxis.set("height", am5.percent(MAIN_PANE_PERCENT));
      lowerValueAxis.setAll({
        height: am5.percent(100 - MAIN_PANE_PERCENT),
        marginTop: PANE_GAP,
      });
    }

    // Axis labels are created with the placeholder text `"{category}"`, so the adapter reads the
    // real category off the label's data item instead of the incoming text.
    categoryAxis.get("renderer").labels.template.adapters.add("text", (text, target) => {
      const dataItem = target.dataItem as am5.DataItem<am5xy.ICategoryAxisDataItem> | undefined;
      const category = dataItem?.get("category");
      return category ? formatCategory(category, AXIS_DATE_FORMAT) : text;
    });

    // `{categoryLabel}` is the formatted category, `{name}` the series label and
    // `{valueX}`/`{valueY}` the value axis — vertical charts put the number on Y, horizontal
    // charts on X.
    const tooltipText = `{${CATEGORY_LABEL_FIELD}}\n[bold]{name}:[/] ${horizontal ? "{valueX}" : "{valueY}"}`;

    function attachTooltip(entry: am5xy.XYSeries) {
      entry.set(
        "tooltip",
        am5.Tooltip.new(root, {
          labelText: tooltipText,
          autoTextColor: false,
          getFillFromSprite: false,
          pointerOrientation: "horizontal",
        }),
      );
      const tooltip = entry.get("tooltip");
      tooltip?.get("background")?.setAll({
        fill: am5.color(0xffffff),
        fillOpacity: 0.95,
        stroke: am5.color(0xe0e5e8),
      });
      tooltip?.label.setAll({ fill: am5.color(0x25282d), fontSize: 12 });
    }

    function createSeries(def: XySeriesDef, paneAxis: typeof valueAxis) {
      const settings = {
        name: def.name,
        xAxis: horizontal ? paneAxis : categoryAxis,
        yAxis: horizontal ? categoryAxis : paneAxis,
        stacked,
        fill: am5.color(def.color),
        stroke: am5.color(def.color),
        ...(horizontal
          ? { valueXField: def.field, categoryYField: categoryField }
          : { valueYField: def.field, categoryXField: categoryField }),
      };

      if (def.kind === "column") {
        const columnSeries = chart.series.push(am5xy.ColumnSeries.new(root, settings));
        columnSeries.columns.template.setAll({
          strokeOpacity: 0,
          fillOpacity: 1,
          width: am5.percent(60),
          tooltipText,
        });
        attachTooltip(columnSeries);
        return columnSeries;
      }

      const lineSeries = chart.series.push(am5xy.LineSeries.new(root, settings));
      lineSeries.strokes.template.setAll({ strokeWidth: 2 });
      if (def.kind === "area") {
        lineSeries.fills.template.setAll({ visible: true, fillOpacity: 0.5 });
      }
      // Bullets give hover targets on each data point so the tooltip is easy to invoke on a
      // line chart (otherwise users have to hit the thin stroke).
      lineSeries.bullets.push(() =>
        am5.Bullet.new(root, {
          sprite: am5.Circle.new(root, {
            radius: 4,
            fill: am5.color(def.color),
            stroke: am5.color(0xffffff),
            strokeWidth: 2,
            tooltipText,
          }),
        }),
      );
      attachTooltip(lineSeries);
      return lineSeries;
    }

    const createdSeries = [
      ...series.map((def) => createSeries(def, valueAxis)),
      ...(lowerValueAxis ? lowerSeries.map((def) => createSeries(def, lowerValueAxis)) : []),
    ];

    // Shared crosshair cursor — snaps the active series bullet to the hovered category so the
    // tooltip appears even if the user doesn't land exactly on a bullet or column.
    chart.set(
      "cursor",
      am5xy.XYCursor.new(root, {
        behavior: "none",
        xAxis: horizontal ? valueAxis : categoryAxis,
        yAxis: horizontal ? categoryAxis : valueAxis,
      }),
    );

    builtRef.current = { categoryAxis, series: createdSeries };

    return () => {
      builtRef.current = null;
      root.dispose();
    };
  }, [categoryField, series, lowerSeries, stacked, horizontal]);

  useLayoutEffect(() => {
    const built = builtRef.current;
    if (!built) {
      return;
    }

    const rows = data.map((row) => ({
      ...row,
      [CATEGORY_LABEL_FIELD]: formatCategory(row[categoryField], TOOLTIP_DATE_FORMAT),
    }));
    built.categoryAxis.data.setAll(rows);
    built.series.forEach((entry) => entry.data.setAll(rows));
    // The structural props are listed too: a rebuilt chart starts empty, whether or not the
    // data changed with it.
  }, [data, categoryField, series, lowerSeries, stacked, horizontal]);

  return <div ref={containerRef} style={{ width: "100%", height }} />;
}
