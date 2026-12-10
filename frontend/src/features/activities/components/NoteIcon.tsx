import { Icon, IconName } from "@swo/design-system/icon";

type IconConfig = {
  name: IconName;
  color: string;
};

export function NoteIcon({
  type,
  className,
}: {
  readonly type: "info" | "error";
  readonly className?: string;
}) {
  const icon: IconConfig = {
    name: "help",
    color: "--grey-4",
  };

  switch (type) {
    case "info":
      icon.name = "done";
      icon.color = "--brand-primary";
      break;
    case "error":
      icon.name = "release_alert";
      icon.color = "--brand-danger";
      break;
    default:
      break;
  }

  return <Icon className={className} name={icon.name} size={24} color={`var(${icon.color})`} />;
}
