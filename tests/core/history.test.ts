import { describe, expect, it } from 'vitest';
import { DEFAULT_HISTORY_LIMIT, DEFAULT_MERGE_WINDOW_MS, History } from '../../src/core';

/**
 * A tiny stand-in for the studio store: a number that is edited through a
 * History, with a clock the test controls.
 */
function editor(options?: ConstructorParameters<typeof History<number>>[0]) {
  const history = new History<number>(options);
  let value = 0;
  let now = 1000;
  return {
    history,
    get value() {
      return value;
    },
    wait(ms: number) {
      now += ms;
    },
    set(next: number, key?: string) {
      history.commit(value, { key, now });
      value = next;
    },
    undo() {
      const previous = history.undo(value);
      if (previous !== null) value = previous;
      return previous !== null;
    },
    redo() {
      const next = history.redo(value);
      if (next !== null) value = next;
      return next !== null;
    },
  };
}

describe('History: undo and redo', () => {
  it('starts with nothing to undo or redo', () => {
    const e = editor();
    expect(e.history.canUndo).toBe(false);
    expect(e.history.canRedo).toBe(false);
    expect(e.undo()).toBe(false);
    expect(e.redo()).toBe(false);
  });

  it('walks back and forward through separate changes in order', () => {
    const e = editor();
    e.set(1);
    e.set(2);
    e.set(3);
    expect(e.undo()).toBe(true);
    expect(e.value).toBe(2);
    e.undo();
    expect(e.value).toBe(1);
    e.undo();
    expect(e.value).toBe(0);
    expect(e.history.canUndo).toBe(false);

    e.redo();
    e.redo();
    expect(e.value).toBe(2);
    expect(e.history.canRedo).toBe(true);
    e.redo();
    expect(e.value).toBe(3);
    expect(e.history.canRedo).toBe(false);
  });

  it('a new change throws away the redo steps', () => {
    const e = editor();
    e.set(1);
    e.set(2);
    e.undo();
    expect(e.history.canRedo).toBe(true);
    e.set(9);
    expect(e.history.canRedo).toBe(false);
    e.undo();
    expect(e.value).toBe(1);
  });

  it('clear forgets everything', () => {
    const e = editor();
    e.set(1);
    e.undo();
    e.history.clear();
    expect(e.history.canUndo).toBe(false);
    expect(e.history.canRedo).toBe(false);
  });
});

describe('History: coalescing by key', () => {
  it('merges a run of same-key changes into one step', () => {
    const e = editor();
    // A slider dragged from 0 to 5: many events, a few milliseconds apart.
    for (let v = 1; v <= 5; v++) {
      e.wait(16);
      e.set(v, 'frame.padding');
    }
    expect(e.value).toBe(5);
    e.undo();
    expect(e.value).toBe(0);
    expect(e.history.canUndo).toBe(false);
    e.redo();
    expect(e.value).toBe(5);
  });

  it('does not merge different keys', () => {
    const e = editor();
    e.set(1, 'frame.padding');
    e.set(2, 'frame.radius');
    e.undo();
    expect(e.value).toBe(1);
  });

  it('does not merge changes that have no key', () => {
    const e = editor();
    e.set(1);
    e.set(2);
    e.undo();
    expect(e.value).toBe(1);
  });

  it('starts a new step after a pause longer than the merge window', () => {
    const e = editor();
    e.set(1, 'k');
    e.wait(DEFAULT_MERGE_WINDOW_MS);
    e.set(2, 'k');
    e.wait(DEFAULT_MERGE_WINDOW_MS + 1);
    e.set(3, 'k');
    e.undo();
    expect(e.value).toBe(2);
    e.undo();
    expect(e.value).toBe(0);
  });

  it('measures the pause from the latest change, not the first', () => {
    const e = editor();
    // A slow continuous drag: longer than the window overall, never pausing.
    for (let v = 1; v <= 10; v++) {
      e.wait(DEFAULT_MERGE_WINDOW_MS - 100);
      e.set(v, 'k');
    }
    e.undo();
    expect(e.value).toBe(0);
  });

  it('seal splits two quick drags of the same slider into two steps', () => {
    const e = editor();
    e.set(1, 'k');
    e.set(2, 'k');
    e.history.seal(); // Mouse released.
    e.set(3, 'k');
    e.set(4, 'k');
    e.undo();
    expect(e.value).toBe(2);
    e.undo();
    expect(e.value).toBe(0);
  });

  it('does not merge into a step that was just undone or redone', () => {
    const e = editor();
    e.set(1, 'k');
    e.set(2, 'j');
    e.undo();
    e.set(5, 'k');
    e.undo();
    expect(e.value).toBe(1);

    const r = editor();
    r.set(1, 'k');
    r.undo();
    r.redo();
    r.set(2, 'k');
    r.undo();
    expect(r.value).toBe(1);
  });

  it('honours a custom merge window', () => {
    const e = editor({ mergeWindowMs: 0 });
    e.set(1, 'k');
    e.wait(1);
    e.set(2, 'k');
    e.undo();
    expect(e.value).toBe(1);
  });
});

describe('History: gestures', () => {
  it('records a whole gesture as one step, whatever the keys', () => {
    const e = editor();
    e.history.begin();
    e.set(1, 'blur.add');
    e.wait(2000);
    e.set(2, 'blur.rect');
    e.set(3);
    e.history.end();
    e.undo();
    expect(e.value).toBe(0);
    expect(e.history.canUndo).toBe(false);
  });

  it('records nothing for a gesture that changed nothing', () => {
    const e = editor();
    e.history.begin();
    e.history.end();
    expect(e.history.canUndo).toBe(false);
  });

  it('keeps two gestures as two steps', () => {
    const e = editor();
    e.history.begin();
    e.set(1, 'drag');
    e.set(2, 'drag');
    e.history.end();
    e.history.begin();
    e.set(3, 'drag');
    e.history.end();
    e.undo();
    expect(e.value).toBe(2);
    e.undo();
    expect(e.value).toBe(0);
  });

  it('does not merge a keyed change into the gesture before it', () => {
    const e = editor();
    e.history.begin();
    e.set(1, 'k');
    e.history.end();
    e.set(2, 'k');
    e.undo();
    expect(e.value).toBe(1);
  });

  it('treats nested gestures as the outer one', () => {
    const e = editor();
    e.history.begin();
    e.set(1);
    e.history.begin();
    e.set(2);
    e.history.end();
    e.set(3);
    e.history.end();
    e.undo();
    expect(e.value).toBe(0);
  });

  it('ignores an end without a begin', () => {
    const e = editor();
    e.history.end();
    e.set(1);
    e.set(2);
    e.undo();
    expect(e.value).toBe(1);
  });
});

describe('History: limit', () => {
  it('drops the oldest steps beyond the limit', () => {
    const e = editor({ limit: 3 });
    for (let v = 1; v <= 10; v++) e.set(v);
    let steps = 0;
    while (e.undo()) steps += 1;
    expect(steps).toBe(3);
    expect(e.value).toBe(7);
  });

  it('keeps 200 steps by default', () => {
    const e = editor();
    for (let v = 1; v <= DEFAULT_HISTORY_LIMIT + 50; v++) e.set(v);
    let steps = 0;
    while (e.undo()) steps += 1;
    expect(steps).toBe(DEFAULT_HISTORY_LIMIT);
  });
});
