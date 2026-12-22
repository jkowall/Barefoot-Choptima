import type { GasAnalysis } from "../../engine/gas";
import { describeGas } from "../../engine/gasMessages";
import { InlineFlag, severityTone } from "../../ui";

/** Keep the hazard visible when the explanation is folded. A printed record needs no controls. */
export function GasNotices({ group, liveId, print = false }: {
  readonly group: GasAnalysis;
  readonly liveId?: string;
  readonly print?: boolean;
}) {
  const { mix, messages } = describeGas(group);
  const showMix = liveId ? group.balance !== undefined : messages.length > 0;
  if (!liveId && messages.length === 0) return null;
  return (
    <div aria-live={liveId ? "polite" : undefined} className="bf-gas" id={liveId}>
      {showMix && mix && <p className="bf-reading">{mix}</p>}
      {messages.map(({ title, risk, severity, detail }) => (
        <div key={risk}>
          <InlineFlag tone={severityTone(severity)}>
            <strong>{title}</strong> {risk}
          </InlineFlag>
          {detail && !print && (
            <details>
              <summary>Why it matters<span className="bf-sr-only"> for {title}</span></summary>
              <p>{detail}</p>
            </details>
          )}
        </div>
      ))}
    </div>
  );
}
