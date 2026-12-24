// -----------------------------------------------------------------------------
// The transitions behind the scene triggers, read after read:
//
//   - a stack failing: it enters a failed state (unhealthy, dead, restarting)
//     from a sound one, or it was running and is now stopped without Gladys
//     asking (a crash of its only container, an out-of-memory kill);
//   - a Komodo alert opened: an open alert whose id was not open at the
//     previous read (Komodo opens a new alert, with a new id, each time).
//
// A deploy, start, stop or restart asked through Gladys (scene, widget) is
// expected: it fires nothing — a scene restarting a stack must not trigger
// itself. A stack whose server is unreachable is `unknown`: neither a
// failure nor a recovery, the state before it is kept.
//
// The state is saved under /data (src/store.js): a restart of the integration
// neither misses a transition nor announces one twice. The very first read
// (nothing saved) only records the states and the open alerts, without
// events.
// -----------------------------------------------------------------------------

import { FAILED_STATES, STACK_STATES } from './komodo/model.js';

export const ALERT_TIMINGS = {
  // An operation asked through Gladys stays expected this long at most.
  expectedForMs: 10 * 60_000,
  // A stack gone for that long is forgotten.
  forgetAfterMs: 7 * 24 * 3600_000,
};

/** Whether `state` is a failure after `previous`. */
export function isFailure(previous, state) {
  if (FAILED_STATES.has(state)) {
    return !FAILED_STATES.has(previous);
  }
  return previous === STACK_STATES.RUNNING && state === STACK_STATES.STOPPED;
}

export class Watcher {
  /** @param {object} [saved] what `saved` returned before (src/store.js) */
  constructor(saved = {}, timings = {}) {
    this.timings = { ...ALERT_TIMINGS, ...timings };
    this.seeded = saved.seeded === true;
    this.stacks = saved.stacks && typeof saved.stacks === 'object' ? { ...saved.stacks } : {};
    this.alerts = new Set(Array.isArray(saved.alerts) ? saved.alerts : []);
    // id -> until (ms): operations asked through Gladys, in memory only.
    this.expected = new Map();
  }

  /** What to save under /data. */
  get saved() {
    return {
      seeded: this.seeded,
      stacks: this.stacks,
      alerts: [...this.alerts].sort(),
    };
  }

  /** Gladys is about to operate on the stack `id`: no event for it. */
  expect(id, now) {
    this.expected.set(id, now + this.timings.expectedForMs);
  }

  /** The operation asked through Gladys is over, and read back. */
  done(id) {
    this.expected.delete(id);
  }

  /**
   * Gladys refused the event of a transition: put the previous state back, so
   * that the next read announces it again.
   */
  retryStack(stack, previous) {
    if (this.stacks[stack.id]) {
      this.stacks[stack.id].state = previous;
    }
  }

  retryAlert(alert) {
    this.alerts.delete(alert.id);
  }

  /**
   * Compare a snapshot with the previous one.
   * @returns {{ failed: {stack: object, previous: string}[], opened: object[] }}
   */
  apply(snapshot, now) {
    const found = { failed: [], opened: [] };
    const seen = new Set();
    for (const stack of snapshot.stacks) {
      seen.add(stack.id);
      const previous = this.stacks[stack.id];
      const until = this.expected.get(stack.id);
      const expected = until !== undefined && until > now;
      if (until !== undefined && !expected) {
        this.expected.delete(stack.id);
      }
      if (stack.state === STACK_STATES.UNKNOWN || stack.state === STACK_STATES.DEPLOYING) {
        // Nothing known, or Komodo busy on it: keep the last real state.
        if (previous) {
          previous.seenAt = now;
        }
        continue;
      }
      if (this.seeded && previous && !expected && isFailure(previous.state, stack.state)) {
        found.failed.push({ stack, previous: previous.state });
      }
      this.stacks[stack.id] = { state: stack.state, seenAt: now };
    }
    for (const [id, entry] of Object.entries(this.stacks)) {
      if (!seen.has(id) && now - (entry.seenAt ?? 0) > this.timings.forgetAfterMs) {
        delete this.stacks[id];
      }
    }

    const open = new Set(snapshot.alerts.map((alert) => alert.id));
    if (this.seeded) {
      found.opened = snapshot.alerts.filter((alert) => !this.alerts.has(alert.id));
    }
    this.alerts = open;
    this.seeded = true;
    return found;
  }
}
