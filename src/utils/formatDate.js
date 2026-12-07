/**
 * formatDate.js — one way to render a date, everywhere.
 *
 * The app had four. Some calls passed "en-GB", some passed `undefined` (which
 * follows whatever locale the viewer's browser happens to carry), and some
 * called toLocaleString() bare. So the same timestamp could read "9/10/2026"
 * on one screen and "10/09/2026" on the next — and for a company in Ghana, a
 * US-ordered date is not just inconsistent, it is wrong by a month.
 *
 * Numeric dates are ambiguous by nature: 09/10 is the ninth of October to most
 * of the world and the tenth of September in the United States. Spelling the
 * month out removes the guess entirely, which matters on a stock record and on
 * an audit trail that may have to be defended later.
 *
 * Architecture layer: Utils (L-1) — pure, no app imports.
 */

/* Fixed locale rather than the viewer's: a requisition dated on screen should
   read the same for the storekeeper who raised it and the manager approving
   it, whatever machine each of them happens to be using. */
const LOCALE = "en-GB";

const DATE_OPTS = { day: "2-digit", month: "short", year: "numeric" };
const TIME_OPTS = { hour: "2-digit", minute: "2-digit", hour12: false };

/** Parse defensively — the API can return null, "", or an unparseable string,
 *  and a date cell should degrade to a dash rather than render "Invalid Date". */
const toDate = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** "07 Dec 2026" — for table cells and anywhere the time of day is noise. */
export const formatDate = (value, fallback = "—") => {
  const date = toDate(value);
  return date ? date.toLocaleDateString(LOCALE, DATE_OPTS) : fallback;
};

/** "07 Dec 2026, 14:30" — for audit entries and anything where the moment
 *  matters as much as the day. 24-hour, so there is no am/pm to misread. */
export const formatDateTime = (value, fallback = "—") => {
  const date = toDate(value);
  if (!date) return fallback;
  return `${date.toLocaleDateString(LOCALE, DATE_OPTS)}, ${date.toLocaleTimeString(
    LOCALE,
    TIME_OPTS
  )}`;
};
