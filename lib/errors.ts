// What a phone says when it can't reach the internet, for example
// "Network request failed" or "fetch failed: Unable to resolve host ...".
const NO_CONNECTION = /network request failed|fetch failed|network error|unable to resolve host|offline|timed? ?out/i;

/**
 * The words to show staff when something failed.
 *
 * Supabase's errors aren't Error objects, so checking `error instanceof Error`
 * misses them and the failure goes by without a word.
 */
export function getErrorText(error: unknown, fallback: string): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error ? String(error.message ?? '').trim() : '';

  if (NO_CONNECTION.test(message)) {
    return 'Check your internet connection and try again.';
  }

  // "{}" is all Supabase passes on when its server is briefly down.
  return message && message !== '{}' ? message : fallback;
}
