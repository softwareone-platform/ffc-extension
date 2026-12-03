import { ReactNode } from "react";

export type InlineTagProps = {
  children: ReactNode;
};

/** A short note after a label, e.g. that what it names is mock data. Goes inside the label's element. */
export function InlineTag({ children }: InlineTagProps) {
  return (
    <>
      {" "}
      <span className={"ffc-inline-tag"}>{children}</span>
    </>
  );
}
