import { Avatar } from "@swo/design-system/avatar";
import { EntityReferenceCell } from "@swo/design-system/entity-reference-cell";
import { InPageHighlight } from "@swo/design-system/in-page-highlight";
import { Navigation } from "@swo/design-system/navigation";
import { Skeleton } from "@swo/design-system/skeleton";
import { DisplayValue, NO_VALUE } from "@swo/design-system/utils";

import { ActivityLogDetailRead } from "~api/ffc-api-model/types.gen";
import { EntityProperties } from "~shared/components/properties/EntityProperties";
import { useFixedT } from "~shared/hooks/useFixedT";

import style from "./ActivityHighlights.module.scss";

export function ActivityHighlights({ activity }: { readonly activity: ActivityLogDetailRead }) {
  const tProperties = useFixedT("activities:details:highlights:properties");
  return (
    <Navigation.Highlights>
      {activity?.id ? (
        <>
          <EntityProperties
            style="inline"
            tNamespace="activities:details:highlights:properties"
            properties={[
              {
                label: "",
                value: (
                  <>
                    {activity.events.recorded.by ? (
                      <div className={style["actor"]}>
                        <EntityReferenceCell
                          primaryContent={activity.events.recorded.by.name}
                          secondaryContent={activity.events.recorded.by.id || NO_VALUE}
                          secondaryContentMaxHeight={50}
                          icon={
                            <Avatar
                              size={32}
                              shape="square"
                              isToUseJdenticon={true}
                              jdenticonValue={
                                activity.events.recorded.by.id ??
                                activity.events.recorded.by.name ??
                                ""
                              }
                            />
                          }
                        />
                      </div>
                    ) : (
                      NO_VALUE
                    )}
                  </>
                ),
                type: "raw",
              },
              {
                label: "recorded_at",
                value: activity.events.recorded.at,
                type: "datetime",
              },
              {
                label: "actionId",
                value: activity.action,
                type: "string",
              },
              {
                label: "changeRecordsNumber",
                value: activity.changes?.length ?? 0,
                type: "raw",
              },
            ]}
          />
          <div className={style["message"]}>
            <InPageHighlight style="inline">
              <InPageHighlight.Item title={tProperties("message")}>
                <DisplayValue value={activity.message} />
              </InPageHighlight.Item>
            </InPageHighlight>
          </div>
        </>
      ) : (
        <Skeleton rows={1} cols={1} />
      )}
    </Navigation.Highlights>
  );
}
