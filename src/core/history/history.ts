/**
 * Undo / redo as a stack of snapshots. It suits immutable state such as a
 * recipe: each step keeps a reference to the state before a change, so there
 * are no inverse operations to get wrong.
 *
 * Continuous edits are coalesced into one step in two ways:
 * - a gesture (`begin` ... `end`): every commit inside it is one step, which
 *   is how a drag on the stage is recorded;
 * - a key: consecutive commits with the same key that arrive within
 *   `mergeWindowMs` of each other are one step, which is how a slider or
 *   typing into a field is recorded.
 */

export interface HistoryOptions {
  /** Oldest steps are dropped beyond this many. */
  limit?: number;
  /** Longest pause between two same-key commits that still merges them. */
  mergeWindowMs?: number;
}

export interface CommitOptions {
  /** Names what is being edited, e.g. "frame.padding". Omit for a change that always stands alone. */
  key?: string;
  /** Timestamp in milliseconds. Injected so the merge window can be tested. */
  now?: number;
}

export const DEFAULT_HISTORY_LIMIT = 200;
export const DEFAULT_MERGE_WINDOW_MS = 600;

export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private readonly limit: number;
  private readonly mergeWindowMs: number;

  private lastKey: string | null = null;
  private lastTime = 0;
  private gestureDepth = 0;
  /** True once the open gesture has recorded its single step. */
  private gestureCommitted = false;

  constructor(options: HistoryOptions = {}) {
    this.limit = Math.max(1, options.limit ?? DEFAULT_HISTORY_LIMIT);
    this.mergeWindowMs = options.mergeWindowMs ?? DEFAULT_MERGE_WINDOW_MS;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Records the state as it was just before a change. Call it before applying
   * the change. Returns false when the change was merged into the previous step.
   */
  commit(before: T, options: CommitOptions = {}): boolean {
    const now = options.now ?? Date.now();
    const key = options.key ?? null;
    this.future = [];

    if (this.gestureDepth > 0) {
      if (this.gestureCommitted) return false;
      this.gestureCommitted = true;
      this.lastKey = null;
      this.push(before);
      return true;
    }

    const merges =
      key !== null && key === this.lastKey && now - this.lastTime <= this.mergeWindowMs && this.past.length > 0;
    this.lastKey = key;
    this.lastTime = now;
    if (merges) return false;
    this.push(before);
    return true;
  }

  /** Opens a gesture. Gestures may nest; only the outermost one counts. */
  begin(): void {
    if (this.gestureDepth === 0) this.gestureCommitted = false;
    this.gestureDepth += 1;
  }

  end(): void {
    if (this.gestureDepth === 0) return;
    this.gestureDepth -= 1;
    if (this.gestureDepth === 0) this.seal();
  }

  /** Makes sure the next commit starts a new step, e.g. when a slider is released. */
  seal(): void {
    this.lastKey = null;
  }

  /** Steps back. Pass the current state; returns the state to restore, or null. */
  undo(current: T): T | null {
    const previous = this.past.pop();
    if (previous === undefined) return null;
    this.future.push(current);
    this.seal();
    return previous;
  }

  /** Steps forward again. Pass the current state; returns the state to restore, or null. */
  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    this.seal();
    return next;
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.gestureDepth = 0;
    this.gestureCommitted = false;
    this.seal();
  }

  private push(state: T): void {
    this.past.push(state);
    if (this.past.length > this.limit) this.past.splice(0, this.past.length - this.limit);
  }
}
