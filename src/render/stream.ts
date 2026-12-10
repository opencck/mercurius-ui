// A streaming answer grows by small pieces. Parsing the whole text on every piece costs the length of the text times
// the number of pieces; instead finished top-level blocks (split on a blank line outside a code fence) are settled
// once and only the open tail is parsed again.
// spec: brief/client-app.md#вид-чат-и-вид-консоль — законченные блоки Markdown не разбираются заново
// ref: references/hermes-agent/ui-tui/src/components/streamingMarkdown.tsx@e96221fa:L37-L127 (advanceScan) — the
// forward scanner with fence state, idempotent and reset when the text stops extending what was scanned; display
// math is left out: we do not render formulas.

export interface ScanState {
  /** finished top-level blocks, in order; only grows */
  blocks: string[];
  /** inside an unclosed ``` or ~~~ fence at the scan position */
  fence: boolean;
  /** the prefix whose complete lines are scanned */
  scanned: string;
  /** length of the settled prefix (all blocks together) */
  settled: number;
}

export function createScan(): ScanState {
  return { blocks: [], fence: false, scanned: '', settled: 0 };
}

/**
 * Folds the newly arrived complete lines of `text` into the state, settling a block at every blank line outside a
 * fence. Calling it again with the same text changes nothing; a text that no longer starts with what was scanned
 * starts the state over.
 */
export function advanceScan(text: string, state: ScanState): void {
  if (!text.startsWith(state.scanned)) {
    Object.assign(state, createScan());
  }
  const start = state.scanned.length;
  let i = start;
  while (i < text.length) {
    const nl = text.indexOf('\n', i);
    if (nl < 0) {
      // a partial last line may still open a fence: it stays in the tail
      break;
    }
    if (nl === i) {
      if (i > 0 && !state.fence) {
        const block = text.slice(state.settled, nl + 1);
        if (/\S/.test(block)) {
          state.blocks.push(block);
          state.settled = nl + 1;
        }
      }
    } else if (/^(?:`{3,}|~{3,})/.test(text.slice(i, nl).trim())) {
      state.fence = !state.fence;
    }
    i = nl + 1;
  }
  if (i > start) {
    state.scanned += text.slice(start, i);
  }
}
