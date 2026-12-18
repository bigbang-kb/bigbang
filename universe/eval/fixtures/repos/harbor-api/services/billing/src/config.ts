// billing-service settings, read from the environment once at startup.

export const config = {
  /** Paywell's API key: from the cluster's secret store, never in the repo. */
  paywellApiKey: required("PAYWELL_API_KEY"),
  /** Minutes between retries of a failed charge. */
  retryIntervalMinutes: number("RETRY_INTERVAL_MINUTES", 10),
  /** Retries before the rider's account is suspended. */
  maxRetries: number("MAX_RETRIES", 3),
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function number(name: string, fallback: number): number { return Number(process.env[name] ?? fallback); }
