import type { DatasourceType } from "~api/ffc-api-model";
import { makeDatasource, makeDatasourceParent } from "~test-utils";

import { FORCE_IMPORT_ENABLED_TYPES, isForceImportEnabled } from "./constants";

describe("data-sources constants", () => {
  it.each<DatasourceType>(["azure_cnr", "gcp_cnr"])("marks %s as force-import enabled", (type) => {
    expect(isForceImportEnabled(makeDatasource({ type }))).toBe(true);
    expect(FORCE_IMPORT_ENABLED_TYPES.has(type)).toBe(true);
  });

  it.each<DatasourceType>(["azure_cnr", "gcp_cnr"])(
    "keeps %s force-import enabled when it has a parent",
    (type) => {
      expect(isForceImportEnabled(makeDatasource({ type, parent: makeDatasourceParent() }))).toBe(
        true,
      );
    },
  );

  it("does not list aws_cnr in FORCE_IMPORT_ENABLED_TYPES", () => {
    expect(FORCE_IMPORT_ENABLED_TYPES.has("aws_cnr")).toBe(false);
  });

  it.each([
    ["omitted", undefined],
    ["null", null],
  ])("enables force-import for a root aws_cnr datasource (parent %s)", (_, parent) => {
    expect(isForceImportEnabled(makeDatasource({ type: "aws_cnr", parent }))).toBe(true);
  });

  it("does not enable force-import for a child aws_cnr datasource", () => {
    expect(
      isForceImportEnabled(makeDatasource({ type: "aws_cnr", parent: makeDatasourceParent() })),
    ).toBe(false);
  });

  it.each<DatasourceType>(["azure_tenant", "gcp_tenant", "focus", "unknown"])(
    "does not enable force-import for %s",
    (type) => {
      expect(isForceImportEnabled(makeDatasource({ type }))).toBe(false);
    },
  );
});
