let channel: MessageChannel | null = null;
const waiting: Array<() => void> = [];

/**
 * Lets other tasks run, such as a newer message to a worker, then continues.
 * Browsers delay nested timers by at least 4 ms; a message has no such delay.
 */
export function yieldTask(): Promise<void> {
  return new Promise((resolve) => {
    channel ??= openChannel();
    if (waiting.push(resolve) === 1) holdProcess(channel.port1, true);
    channel.port2.postMessage(null);
  });
}

function openChannel(): MessageChannel {
  const opened = new MessageChannel();
  opened.port1.onmessage = () => {
    const resolve = waiting.shift();
    if (waiting.length === 0) holdProcess(opened.port1, false);
    resolve?.();
  };
  return opened;
}

/** An open port keeps Node, which runs the tests, alive. Browsers have neither method. */
function holdProcess(port: MessagePort & { ref?: () => void; unref?: () => void }, hold: boolean): void {
  if (hold) port.ref?.();
  else port.unref?.();
}
