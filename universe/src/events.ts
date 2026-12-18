// Events between universe's parts. The knowledge layer announces what happened
// to a project's knowledge; the agent layer decides what that means for agents.
// Handlers run synchronously, in the order they subscribed.

export interface UniverseEvents {
  /** A project's knowledge is available: first time, updated, or back after a withdrawal. */
  knowledgeAvailable: { slug: string; snapshotId: string; change: "created" | "updated" | "restored" };
  /** A project was withdrawn from the hub. */
  knowledgeWithdrawn: { slug: string };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private readonly handlers = new Map<keyof UniverseEvents, Handler<never>[]>();

  on<K extends keyof UniverseEvents>(event: K, handler: Handler<UniverseEvents[K]>): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler as Handler<never>);
    this.handlers.set(event, list);
  }

  emit<K extends keyof UniverseEvents>(event: K, payload: UniverseEvents[K]): void {
    for (const handler of (this.handlers.get(event) ?? []) as Handler<UniverseEvents[K]>[]) handler(payload);
  }
}
