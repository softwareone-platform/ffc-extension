import { useActivityDetailsApi } from "~activities/api";
import { Status } from "~shared/components/entity-status-chip";
import { PageShell } from "~shared/components/page-shell";

type Props = {
  activityId: string;
  backUrl: string;
};

export function ActivityDetailsHeader({ activityId, backUrl }: Readonly<Props>) {
  const { data: entity } = useActivityDetailsApi(activityId);

  const title = (
    <span>
      {entity?.id}
      {entity?.id && (
        <span className="entity-status">
          <Status status={entity?.status} />
        </span>
      )}
    </span>
  );

  return (
    <PageShell.Header
      backUrl={backUrl}
      title={title}
      subtitle={entity?.id ? `Activity: ${entity.action}` : "Activity details"}
      avatar={{
        type: "text",
        shape: "circle",
        text: entity?.id ?? "?",
        isToUseJdenticon: true,
        jdenticonValue: entity?.id ?? entity?.action ?? "",
      }}
    />
  );
}
