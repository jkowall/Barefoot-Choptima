/**
 * Today's Maintenance due panel: the diver's reminders that are due, coming up, or missing a date,
 * and the cells inside the order lead time. Which items and every word come from the engine
 * (`remindersToShow`, `cellOrderDue`, src/engine/reminders/messages.ts); this file only lays them out.
 */
import { cellOrderDue, remindersToShow } from "../../engine";
import { describeCellOrder, describeReminder } from "../../engine/reminders/messages";
import { Button, Callout, ChevronRightIcon, severityTone } from "../../ui";
import { navigate } from "../hooks";
import { useApp } from "../store";
import { MAINTENANCE } from "../words";

export function MaintenanceDue({ today }: { readonly today: string }) {
  const { reminders, cells, settings } = useApp();
  const lead = settings?.cellOrderLeadDays;
  const due = remindersToShow(reminders, today);
  const orders = lead === undefined ? [] : cellOrderDue(cells.map(({ record, state }) => ({ record, status: state.status })), lead, today);
  const serialOf = (cellId: string) => cells.find((cell) => cell.record.id === cellId)?.record.serial ?? cellId;
  return (
    <section aria-labelledby="today-maintenance" className="bf-panel">
      <h2 className="bf-panel__title" id="today-maintenance">{MAINTENANCE.dueTitle}</h2>
      {due.length === 0 && orders.length === 0 ? <p className="bf-panel__empty">{MAINTENANCE.dueNone}</p> : (
        <ul className="bf-due">
          {due.map(({ reminder, status }) => {
            const message = describeReminder(status);
            return (
              <li className="bf-due__item" key={reminder.id}>
                <p className="bf-due__cell"><span>{reminder.title}</span></p>
                <Callout title={message.headline} tone={severityTone(message.severity)}>
                  {message.detail !== "" && <p>{message.detail}</p>}
                </Callout>
              </li>
            );
          })}
          {lead !== undefined && orders.map((order) => {
            const message = describeCellOrder(order, lead);
            return (
              <li className="bf-due__item" key={`order-${order.cellId}`}>
                <p className="bf-due__cell"><span className="bf-reading">{MAINTENANCE.cellLine(serialOf(order.cellId))}</span></p>
                <Callout title={message.headline} tone={severityTone(message.severity)}>
                  <p>{message.detail}</p>
                </Callout>
              </li>
            );
          })}
        </ul>
      )}
      <div className="bf-setting__actions">
        <Button icon={<ChevronRightIcon />} onClick={() => navigate("maintenance")} variant="secondary">{MAINTENANCE.dueOpen}</Button>
      </div>
    </section>
  );
}
