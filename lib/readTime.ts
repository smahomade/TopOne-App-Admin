/**
 * What staff type for a time, such as "9", "9.30", "0930" or "5:30pm", as the
 * database keeps it ("09:30"). Null when it isn't a time.
 */
export const readTime = (text: string): string | null => {
  const match = text.trim().toLowerCase().match(/^(\d{1,2})(?:[:.]?(\d{2}))?(?::\d{2})?\s*(am|pm)?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (match[3]) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (match[3] === 'pm' ? 12 : 0);
  }
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};
