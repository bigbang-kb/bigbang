// Pricing a finished ride. Amounts are in euro cents.
import type { Ride, Rider } from "./types";

const UNLOCK_FEE = 100; // €1.00
const PER_MINUTE = 15; // €0.15 per started minute
const PASS_FREE_MINUTES = 45;

const startedMinutes = (ride: Ride) => Math.ceil((ride.endedAt.getTime() - ride.startedAt.getTime()) / 60_000);

/**
 * Pay as you go: the unlock fee, then every started minute.
 *
 * A 20-minute ride costs 100 + 20 × 15 = 400 cents, €4.00.
 */
function payAsYouGo(ride: Ride): number {
  const minutes = startedMinutes(ride);
  return UNLOCK_FEE + minutes * PER_MINUTE;
}

export function fare(ride: Ride, rider: Rider): number {
  // The overtime fee is added by rides-service (limits.go), not here.
  return rider.hasMonthlyPass ? withPass(ride) : payAsYouGo(ride);
}


/**
 * Monthly pass: no unlock fee, and the first 45 minutes of every
 * ride are free. Minutes after that cost the same as without a
 * pass. The pass itself (€19.00 a month) is billed by the app
 * store subscription, not here.
 */
function withPass(ride: Ride): number {
  const minutes = startedMinutes(ride);
  const paid = Math.max(0, minutes - PASS_FREE_MINUTES);
  return paid * PER_MINUTE;
}

// Fares are never negative and never rounded: cents are exact.
export function assertFare(cents: number): void {
  if (!Number.isInteger(cents) || cents < 0) throw new Error(`bad fare ${cents}`);
}
