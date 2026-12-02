/**
 * TEMPORARY: the homepage is WHOA Town for one day.
 *
 * ─────────────────────────────────────────────────────────────────
 *  TO PUT THE NORMAL HOMEPAGE BACK, SET THIS TO false. THAT IS ALL.
 * ─────────────────────────────────────────────────────────────────
 *
 * Turned on 2 December 2026. One boolean, because a stunt that is
 * awkward to undo is a stunt that outstays its welcome: the solar
 * system, the rocket trail, the page's own zoom behaviour and the
 * boot sequence all read from here, so flipping it restores the
 * homepage exactly as it was with nothing left behind.
 *
 * /whoakemon is untouched and stays where it is. This only changes
 * what "/" serves.
 */
export const HOMEPAGE_IS_WHOAKEMON = true;

/**
 * How long the boot sequence runs before the game takes over, in ms.
 *
 * Long enough to register as a deliberate moment, short enough that
 * somebody who just wanted the shop is not held hostage by it. Any
 * key, click or tap skips the rest of it regardless.
 */
export const BOOT_MS = 2600;
