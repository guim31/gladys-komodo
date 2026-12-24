// -----------------------------------------------------------------------------
// The transitions behind the scene triggers, read after read:
//
//   - a stack failing: it enters a failed state (unhealthy, dead, restarting)
//     from a sound one, or it was running and is now stopped (a crash of its
//     only container, an out-of-memory kill). The hub then asks Komodo whether
//     an execution ran on it meanwhile (a stop from the Komodo UI, a
//     procedure): such a change is not a failure (src/hub.js);
//   - a new Komodo alert: an alert of the latest page newer than the last one
//     seen (Komodo records some alerts already resolved: a stack state
//     change, an image update, a failed build), or an open alert whose level
//     rose (Komodo raises a CPU, memory or disk alert from WARNING to
//     CRITICAL on the same alert).
//
// A deploy, start, stop or restart asked through Gladys (scene, widget) is
// expected: it fires nothing — a scene restarting a stack must not trigger
// itself. A stack whose server is unreachable is `unknown`, and a stack
// Komodo deploys is `deploying`: neither a failure nor a recovery, the state
// before them is kept.
//
// The state is saved under /data (src/store.js), with the address of the
// Komodo it belongs to: a restart of the integration neither misses a
// transition nor announces one twice. The very first read (nothing saved)
// only records the states and the alerts, without events.
// -----------------------------------------------------------------------------

import { FAILED_STATES, LEVELS, STACK_STATES } from './komodo/model.js';

export const ALERT_TIMINGS = {
  // An operation asked through Gladys stays expected this long at most.
  expectedForMs: 10 * 60_000,
  // A stack gone for that long is forgotten.
  forgetAfterMs: 7 * 24 * 3600_000,
  // `seenAt` is refreshed this often at most (fewer writes under /data).
  touchEveryMs: 3600_000,
  // Komodo records the state change of an operation at its next alert tick:
  // its StackStateChange alert is Gladys' own for this long after the end.
  ownAlertGraceMs: 3 * 60_000,
};

const LEVEL_RANK = { [LEVELS.OK]: 0, [LEVELS.WARNING]: 1, [LEVELS.CRITICAL]: 2 };

/** Whether `state` is a failure after `previous`. */
export function isFailure(previous, state) {
  if (FAILED_STATES.has(state)) {
    return !FAILED_STATES.has(previous);
  }
  return previous === STACK_STATES.RUNNING && state === STACK_STATES.STOPPED;
}

export class Watcher {
  /**
   * @param {object} [saved] what `saved` returned before (src/store.js)
   * @param {object} [timings] ALERT_TIMINGS overrides
   */
  constructor(saved = {}, timings = {}) {
    this.timings = { ...ALERT_TIMINGS, ...timings };
    this.url = typeof saved.url === 'string' ? saved.url : null;
    this.seeded = saved.seeded === true;
    this.stacks = saved.stacks && typeof saved.stacks === 'object' ? { ...saved.stacks } : {};
    // Ids of the latest page of alerts, and the newest time seen.
    this.recent = new Set(Array.isArray(saved.recent) ? saved.recent : []);
    this.lastAlertTs = Number.isFinite(saved.lastAlertTs) ? saved.lastAlertTs : 0;
    // Open alerts: id -> level.
    this.levels = saved.levels && typeof saved.levels === 'object' ? { ...saved.levels } : {};
    // id -> { count, until }: operations asked through Gladys, in memory only.
    this.expected = new Map();
    // id -> { from, to }: when Gladys operated on the stack, to recognize the
    // StackStateChange alerts Komodo records for it.
    this.operated = new Map();
  }

  /** What to save under /data. */
  get saved() {
    return {
      url: this.url,
      seeded: this.seeded,
      stacks: this.stacks,
      recent: [...this.recent].sort(),
      lastAlertTs: this.lastAlertTs,
      levels: this.levels,
    };
  }

  /** Gladys is about to operate on the stack `id`: no event for it. */
  expect(id, now) {
    const entry = this.expected.get(id) ?? { count: 0, until: 0 };
    entry.count += 1;
    entry.until = Math.max(entry.until, now + this.timings.expectedForMs);
    this.expected.set(id, entry);
    const window = this.operated.get(id);
    this.operated.set(id, {
      from: Math.min(window?.from ?? now, now),
      to: Math.max(window?.to ?? 0, entry.until + this.timings.ownAlertGraceMs),
    });
  }

  /** One operation asked through Gladys is over, and read back. */
  done(id, now) {
    const window = this.operated.get(id);
    if (window && Number.isFinite(now)) {
      const entry = this.expected.get(id);
      // The last one over: its alert may still come, for a little while.
      if (!entry || entry.count <= 1) {
        window.to = now + this.timings.ownAlertGraceMs;
      }
    }
    const entry = this.expected.get(id);
    if (entry) {
      entry.count -= 1;
      if (entry.count <= 0) {
        this.expected.delete(id);
      }
    }
  }

  /** A StackStateChange alert recorded for an operation of Gladys. */
  isOwnAlert(alert) {
    if (alert.type !== 'StackStateChange') {
      return false;
    }
    const window = this.operated.get(alert.targetId);
    // Komodo's clock may run a few seconds apart.
    return window !== undefined && alert.ts >= window.from - 10_000 && alert.ts <= window.to;
  }

  isExpected(id, now) {
    const entry = this.expected.get(id);
    if (entry && entry.until <= now) {
      this.expected.delete(id);
      return false;
    }
    return entry !== undefined;
  }

  /**
   * Gladys refused the event of a transition (or it was not one): put the
   * previous state back, so that the next read decides again.
   */
  retryStack(stack, previous) {
    if (this.stacks[stack.id]) {
      this.stacks[stack.id].state = previous;
    }
  }

  retryAlert(alert, previousLevel) {
    this.recent.delete(alert.id);
    this.lastAlertTs = Math.min(this.lastAlertTs, alert.ts);
    if (previousLevel !== undefined && this.levels[alert.id] !== undefined) {
      this.levels[alert.id] = previousLevel;
    }
  }

  /**
   * Compare a snapshot with the previous one.
   * @returns {{
   *   failed: { stack: object, previous: string, seenAt: number|null }[],
   *   alerts: { alert: object, previousLevel?: string }[],
   * }}
   */
  apply(snapshot, now) {
    const found = { failed: [], alerts: [] };
    const seen = new Set();
    for (const stack of snapshot.stacks) {
      seen.add(stack.id);
      const previous = this.stacks[stack.id];
      if (stack.state === STACK_STATES.UNKNOWN || stack.state === STACK_STATES.DEPLOYING) {
        // Nothing known, or Komodo busy on it: keep the last real state.
        if (previous && now - (previous.seenAt ?? 0) >= this.timings.touchEveryMs) {
          previous.seenAt = now;
        }
        continue;
      }
      // A stack created since the last read starts from "not deployed".
      const before = previous?.state ?? (this.seeded ? STACK_STATES.DOWN : null);
      if (before !== null && !this.isExpected(stack.id, now) && isFailure(before, stack.state)) {
        found.failed.push({ stack, previous: before, seenAt: previous?.seenAt ?? null });
      }
      if (
        !previous ||
        previous.state !== stack.state ||
        now - (previous.seenAt ?? 0) >= this.timings.touchEveryMs
      ) {
        this.stacks[stack.id] = { state: stack.state, seenAt: now };
      }
    }
    for (const [id, entry] of Object.entries(this.stacks)) {
      if (!seen.has(id) && now - (entry.seenAt ?? 0) > this.timings.forgetAfterMs) {
        delete this.stacks[id];
      }
    }

    // New alerts of the latest page.
    const announced = new Set();
    if (this.seeded) {
      for (const alert of snapshot.recent ?? []) {
        if (!this.recent.has(alert.id) && alert.ts >= this.lastAlertTs && !this.isOwnAlert(alert)) {
          found.alerts.push({ alert });
          announced.add(alert.id);
        }
      }
    }
    if ((snapshot.recent ?? []).length > 0) {
      this.recent = new Set(snapshot.recent.map((alert) => alert.id));
      this.lastAlertTs = Math.max(this.lastAlertTs, ...snapshot.recent.map((alert) => alert.ts));
    }

    // Open alerts whose level rose.
    const levels = {};
    for (const alert of snapshot.alerts) {
      const previousLevel = this.levels[alert.id];
      levels[alert.id] = alert.level;
      if (
        this.seeded &&
        previousLevel !== undefined &&
        !announced.has(alert.id) &&
        (LEVEL_RANK[alert.level] ?? 0) > (LEVEL_RANK[previousLevel] ?? 0)
      ) {
        found.alerts.push({ alert, previousLevel });
      }
    }
    this.levels = levels;
    for (const [id, window] of this.operated) {
      if (window.to < now - this.timings.ownAlertGraceMs) {
        this.operated.delete(id);
      }
    }
    this.seeded = true;
    return found;
  }
}
