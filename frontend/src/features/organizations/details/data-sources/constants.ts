import { DatasourceRead, DatasourceType } from "~api/ffc-api-model";

/**
 * Datasource types for which a data import can always be forced.
 * Tenant-level datasources are not importable on their own — their children are.
 * `aws_cnr` is handled separately: only root (parentless) AWS datasources are importable.
 */
export const FORCE_IMPORT_ENABLED_TYPES: ReadonlySet<DatasourceType> = new Set<DatasourceType>([
  "azure_cnr",
  "gcp_cnr",
]);

export function isForceImportEnabled(datasource: DatasourceRead): boolean {
  // The API omits null attributes, so a root datasource has no `parent` key at all.
  if (datasource.type === "aws_cnr" && !datasource.parent) {
    return true;
  }

  return FORCE_IMPORT_ENABLED_TYPES.has(datasource.type);
}
