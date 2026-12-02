import { url } from "node:inspector";

/** Whether test code is currently running inside a debug session. */
export const IS_DEBUG = url() !== undefined;

/**
 * Multiplier for {@linkcode TEST_TIMEOUT} from `ER_TEST_TIMEOUT_SCALE` (default 1). Long verification runs on a shared,
 * busy machine set it so a turn that is only slow is not reported as a soft-lock; a real soft-lock never ends, so it is
 * still caught, just later.
 */
const TIMEOUT_SCALE = Math.max(1, Number(process.env.ER_TEST_TIMEOUT_SCALE) || 1);

/**
 * The amount of time to wait for tests to finish before forcibly cancelling them, in milliseconds. \
 * Set to the maximum allowed 32-bit integer (equivalent to 24.8 days) during debug sessions to avoid timeouts while stepping through code.
 * @remarks
 * Code providing timeouts to external code that will cancel, crash or otherwise stop the test **must** use this constant
 * to avoid prematurely ending debug sessions.
 */
export const TEST_TIMEOUT = IS_DEBUG ? Math.pow(2, 31) - 1 : 20_000 * TIMEOUT_SCALE;

/** A hand-written per-test limit, scaled like {@linkcode TEST_TIMEOUT} (`ER_TEST_TIMEOUT_SCALE`). */
export function scaleTimeout(ms: number): number {
  return IS_DEBUG ? Math.pow(2, 31) - 1 : ms * TIMEOUT_SCALE;
}
