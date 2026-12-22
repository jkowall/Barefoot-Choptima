import { useState } from "react";
import { abandonRun } from "../../engine";
import { Button, Callout, ConfirmDialog, Stage } from "../../ui";
import { ClashNotice } from "../ClashNotice";
import { HeldNotice, HoldNotice } from "../SyncNotices";
import { isNewerContent, titleOfRun } from "../content";
import { navigate } from "../hooks";
import { outcomeMessage, OutcomeCallout, type ScreenMessage } from "../outcome";
import { BackLink } from "../StageLink";
import { standingOf } from "../standing";
import { issueOn, selectRun, selectSheet, thresholds, useApp, type LoadedRun } from "../store";
import { GENERATION_SHORT, NAV, RUNNER, UNHELD } from "../words";

/**
 * A run whose list this app does not hold. No step can be shown or recorded, so the screen says why
 * and offers the ways on: end the run, which keeps its records, or see it in History. A run from a
 * newer version is not offered an end: updating this app opens it.
 */
export function UnheldRun({ run }: { readonly run: LoadedRun }) {
  const busy = useApp((state) => state.busy);
  const [abandoning, setAbandoning] = useState(false);
  const [error, setError] = useState<ScreenMessage | undefined>(undefined);
  const newer = isNewerContent(run.state.content);
  const canEnd = run.state.status === "active" && !newer;

  const abandon = async () => {
    setAbandoning(false);
    const outcome = await issueOn(run, (context, current) => abandonRun(undefined, current, { linearityThresholds: thresholds(useApp.getState().settings) }, context));
    if (outcome.ok) {
      selectRun(undefined);
      navigate("today");
      return;
    }
    setError(outcomeMessage(outcome));
  };

  return (
    <>
      <Stage back={<BackLink to="today" />} heading={titleOfRun(run)} note={GENERATION_SHORT[run.state.generation]} size="band" title={NAV.run} titleHidden />
      <div className="bf-screen bf-runner">
        <OutcomeCallout message={error} />
        <Callout
          actions={
            <>
              {canEnd && <Button disabled={busy} onClick={() => setAbandoning(true)} variant="secondary">{RUNNER.abandon}</Button>}
              <Button onClick={() => { selectSheet(run.runId); navigate("history"); }} variant="secondary">{UNHELD.toHistory}</Button>
            </>
          }
          title={newer ? UNHELD.newerTitle : UNHELD.olderTitle}
          tone="caution"
        >
          <p>{newer ? UNHELD.newerBody : canEnd ? UNHELD.olderBody : UNHELD.olderEndedBody}</p>
        </Callout>
        {/* That it could not be checked follows from the list being gone, which is said above. */}
        {standingOf(run).kind === "unchecked" ? <HoldNotice run={run} /> : <ClashNotice run={run} />}
        <HeldNotice id={run.runId} of="run" />
        <ConfirmDialog
          body={RUNNER.abandonBody}
          confirmLabel={RUNNER.abandonConfirm}
          confirmTone="irreversible"
          onCancel={() => setAbandoning(false)}
          onConfirm={() => void abandon()}
          open={abandoning}
          title={RUNNER.abandonTitle}
        />
      </div>
    </>
  );
}
