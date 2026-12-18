package rides

import "time"

// MaxRideLength is how long a ride may last before it is ended automatically.
const MaxRideLength = 4 * time.Hour

// OvertimeFeeCents (€25.00) is added, on top of the time charge, when a ride reaches MaxRideLength.
const OvertimeFeeCents = 2500

// EnforceLimit ends rides that reached the limit and records the overtime fee.
// It runs every minute from main.go.
func EnforceLimit(r *Ride, now time.Time) {
	if now.Sub(r.StartedAt) < MaxRideLength {
		return
	}
	r.End(now)
	r.OvertimeFeeCents = OvertimeFeeCents
}
