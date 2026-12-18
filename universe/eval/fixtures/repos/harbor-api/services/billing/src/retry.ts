// Retrying failed card charges.
import { config } from "./config";
import { chargeCard } from "./paywell";
import { suspendRider } from "./riders";
import type { Charge } from "./types";

/** Called when a charge fails; schedules the next attempt or suspends the rider. */
export async function onChargeFailed(charge: Charge): Promise<void> {
  // A failed charge is retried MAX_RETRIES times (3), RETRY_INTERVAL_MINUTES apart (10).
  if (charge.attempts <= config.maxRetries) {
    await scheduleRetry(charge, config.retryIntervalMinutes);
    return;
  }

  // The last retry failed too: the rider can't unlock bikes until they pay in the app.
  await suspendRider(charge.riderId, {
    reason: "unpaid_charge",
    chargeId: charge.id,
  });
}

async function scheduleRetry(charge: Charge, minutes: number): Promise<void> {
  const at = new Date(Date.now() + minutes * 60_000);
  await queue.add("retry-charge", { chargeId: charge.id }, { runAt: at });
}

/** Runs a queued retry-charge job. */
export async function retryCharge(charge: Charge): Promise<void> {
  const ok = await chargeCard(charge);
  if (!ok) await onChargeFailed({ ...charge, attempts: charge.attempts + 1 });
}

declare const queue: { add(name: string, data: unknown, opts: { runAt: Date }): Promise<void> };
