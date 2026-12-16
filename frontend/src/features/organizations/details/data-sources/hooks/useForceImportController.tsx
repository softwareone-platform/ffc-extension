import { useCallback, useState } from "react";

import { DatasourceRead } from "~api/ffc-api-model";
import { useOrganizationsApi } from "~organizations/api";
import { ModalControllerProps } from "~shared/components/modal/types";
import { useBaseModalController } from "~shared/hooks/useBaseModalController";
import { toIsoDateString } from "~shared/utils/DateUtils";

export function useForceImportController({ onClose }: ModalControllerProps = {}) {
  const [importFrom, setImportFrom] = useState<Date | undefined>(undefined);
  const { forceReimportDatasource } = useOrganizationsApi();

  const resetImportFrom = useCallback((): void => {
    setImportFrom(undefined);
  }, []);

  const { error, setError, isPending, mutate, cancel } = useBaseModalController({
    namespace: "organization:dataSources:errors",
    mutationFn: ({
      organizationId,
      datasourceId,
      importFrom,
    }: {
      organizationId: string;
      datasourceId: string;
      importFrom?: Date;
    }) =>
      forceReimportDatasource(
        organizationId,
        datasourceId,
        importFrom ? { import_from: toIsoDateString(importFrom) } : undefined,
      ),
    onClose,
    reset: resetImportFrom,
  });

  const reset = useCallback((): void => {
    setError(null);
    resetImportFrom();
  }, [setError, resetImportFrom]);

  const forceImport = useCallback(
    ({
      organizationId,
      datasource,
    }: {
      organizationId: string;
      datasource: DatasourceRead;
    }): void => {
      setError(null);
      mutate({
        organizationId,
        datasourceId: datasource.id,
        importFrom,
      });
    },
    [mutate, importFrom, setError],
  );

  return {
    forceImport,
    error,
    isPending,
    cancel,
    reset,
    importFrom,
    setImportFrom,
  };
}
