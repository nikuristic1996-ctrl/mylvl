/**
 * Which way of booking an award-activity really contains, read from its code – never a number somebody writes down.
 * The running function applies it to its own handler (previewLock.ts), native/tools/preview-protection.mjs to the checkout
 * before a deployment. The database says what it needs: native_preview_status() "booking". Plain JavaScript, so the check
 * runs without installing anything. Every unknown or mixed form is null, and null fits no database.
 *   1  screenshots and manual activities through reserve_screenshot_activity_award
 *   2  screenshots through book_screenshot_v2 and every booking names the session of the caller (pull request 107)
 */
export const BOOKING_HEADER = "x-mylvl-award-booking";

/** @param {string} code @returns {1 | 2 | null} */
export function bookingVersion(code) {
  const text = code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, ""); // a comment is no implementation
  if (!/["'`]reserve_screenshot_activity_award["'`]/.test(text)) return null;
  const called = [...text.matchAll(/\.rpc\(\s*["'`](book_screenshot\w*)["'`]/g)].map((match) => match[1]);
  const mentioned = /book_screenshot/.test(text), namesSession = /\bedge_session\s*:/.test(text);
  if (!mentioned && !namesSession) return 1;
  return called.length > 0 && called.every((name) => name === "book_screenshot_v2") && namesSession ? 2 : null;
}
