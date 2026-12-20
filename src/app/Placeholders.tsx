import { DocumentIcon, EmptyState } from "../ui";
import { PLACEHOLDER } from "./words";

/** A screen that is not part of this build: Status and History. */
export function NotBuilt() {
  return (
    <EmptyState icon={<DocumentIcon />} title={PLACEHOLDER.title}>
      {PLACEHOLDER.body}
    </EmptyState>
  );
}
