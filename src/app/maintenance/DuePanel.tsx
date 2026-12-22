/**
 * Today's Maintenance due panel: the diver's reminders that are due, coming up, or missing a date,
 * and the cells inside the order lead time. Which items and every word come from the engine
 * (`remindersToShow`, `cellOrderDue`, src/engine/reminders/messages.ts); this file only lays them out.
 */
import { cellOrderDue, remindersToShow, type CellOrder } from "../../engine";
import { describeCellOrder, describeReminder } from "../../engine/reminders/messages";
import { Button, Callout, ChevronRightIcon, severityTone } from "../../ui";
import { cellsUncertain, undatedCells } from "../due";
import { navigate } from "../hooks";
import { useApp } from "../store";
import { MAINTENANCE } from "../words";

/** The cells inside the diver's order lead time. None without a lead time. */
export function useCellOrders(today: string): readonly CellOrder[] {
  const cells = useApp((state) => state.cells);
  const lead = useApp((state) => state.settings?.cellOrderLeadDays);
  return lead === undefined ? [] : cellOrderDue(cells.map(({ record, state }) => ({ record, status: state.status })), lead, today);
}

/** One cell to order, by its serial. A list item. */
export function CellOrderItem({ order }: { readonly order: CellOrder }) {
  const lead = useApp((state) => state.settings?.cellOrderLeadDays);
  const serial = useApp((state) => state.cells.find((cell) => cell.record.id === order.cellId)?.record.serial) ?? order.cellId;
  if (lead === undefined) return null;
  const message = describeCellOrder(order, lead);
  return (
    <li className="bf-due__item">
      <p className="bf-due__cell"><span className="bf-reading">{MAINTENANCE.cellLine(serial)}</span></p>
      <Callout title={message.headline} tone={severityTone(message.severity)}>
        <p>{message.detail}</p>
      </Callout>
    </li>
  );
}

export function MaintenanceDue({ today }: { readonly today: string }) {
  const reminders = useApp((state) => state.reminders);
  const due = remindersToShow(reminders, today);
  const orders = useCellOrders(today);
  // One with no dates can be inside the lead time as well.
  const uncertain = useApp((state) => cellsUncertain(state) || undatedCells(state.cells, today).length > 0);
  return (
    <section aria-labelledby="today-maintenance" className="bf-panel">
      <h2 className="bf-panel__title" id="today-maintenance">{MAINTENANCE.dueTitle}</h2>
      {due.length === 0 && orders.length === 0 ? <p className="bf-panel__empty">{uncertain ? MAINTENANCE.dueNoReminder : MAINTENANCE.dueNone}</p> : (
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
          {orders.map((order) => <CellOrderItem key={`order-${order.cellId}`} order={order} />)}
        </ul>
      )}
      <div className="bf-setting__actions">
        <Button icon={<ChevronRightIcon />} onClick={() => navigate("maintenance")} variant="secondary">{MAINTENANCE.dueOpen}</Button>
      </div>
    </section>
  );
}
