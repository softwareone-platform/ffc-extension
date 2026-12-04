import { RegularText } from "@swo/design-system/text";

import type { ChangeRecordRead } from "~api/ffc-api-model";
import { ChangeRecordStatus } from "~features/activities/components/ChangeRecordStatus";
import { DiffViewer } from "~features/activities/components/DiffViewer";
import { Modal } from "~shared/components/modal/Modal";
import { ModalCloseResult } from "~shared/components/modal/types";
import { EntityProperties } from "~shared/components/properties/EntityProperties";
import { useFixedT } from "~shared/hooks/useFixedT";

import style from "./ChangeRecordModal.module.scss";

type Props = {
  isOpen: boolean;
  onClose: (result?: ModalCloseResult) => void;
  className?: string;
  changeRecord: ChangeRecordRead | null;
};

export function ChangeRecordModal({ isOpen, onClose, className, changeRecord }: Readonly<Props>) {
  const tChangeRecord = useFixedT("activities:details:changeRecords");

  return (
    <Modal
      width="1100px"
      isOpen={isOpen}
      onClose={onClose}
      title={tChangeRecord("title")}
      className={className}
      onCancel={() => onClose()}
      onSubmit={() => onClose()}
      submitLabel={tChangeRecord("save")}
      isSubmitting={false}
      submitButtonColor="primary"
      isToShowCloseButton={true}
      actions={<RegularText color="grey-4">{tChangeRecord("disclaimer")}</RegularText>}
    >
      {changeRecord && (
        <>
          <div className={style["change-record-modal__properties"]}>
            <EntityProperties
              style="inline"
              tNamespace="changeRecord:properties"
              properties={[
                {
                  label: "object_type",
                  value: changeRecord.object_type,
                  type: "string",
                },
                {
                  label: "object_id",
                  value: changeRecord.object_id,
                  type: "string",
                },
                {
                  label: "recorded_at",
                  value: changeRecord.recorded_at,
                  type: "datetime",
                },
                {
                  label: "status",
                  value: <ChangeRecordStatus changeRecord={changeRecord} />,
                  type: "raw",
                },
              ]}
            />
          </div>
          <DiffViewer left={changeRecord.before || {}} right={changeRecord.after || {}} />
        </>
      )}
    </Modal>
  );
}
