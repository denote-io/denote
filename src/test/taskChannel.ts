/** Delivers each message as a task of its own, like a browser. Node delivers many in one go. */
export class TaskChannel {
  readonly port1 = new TaskPort();
  readonly port2 = new TaskPort();
  constructor() {
    this.port1.other = this.port2;
    this.port2.other = this.port1;
  }
}

class TaskPort {
  other: TaskPort | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  postMessage(data: unknown): void {
    setImmediate(() => this.other?.onmessage?.({ data }));
  }
}
