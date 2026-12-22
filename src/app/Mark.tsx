import { AlertIcon, CautionIcon } from "../ui";

/** A small mark beside a value that needs a look. Its shape and its words carry it, so no color is needed. */
export function Mark({ alert, words }: { readonly alert: boolean; readonly words: string }) {
  return <span className="bf-look" data-tone={alert ? "alert" : "caution"}>{alert ? <AlertIcon /> : <CautionIcon />}<span className="bf-sr-only">{words}</span></span>;
}
