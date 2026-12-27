/** The local wall-clock representation used by datetime-local inputs and day filters. */
export const toLocalDateTime = (value: string): string => {
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return Number.isFinite(local.getTime()) ? local.toISOString().slice(0, 16) : '';
};
