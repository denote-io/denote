/// <reference lib="webworker" />

import { findMatches, type FindQuery } from "../lib/replace";

self.onmessage = (event: MessageEvent<{ contents: string[]; query: FindQuery }>) => {
  try {
    for (const content of event.data.contents) findMatches(content, event.data.query);
    self.postMessage({});
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
