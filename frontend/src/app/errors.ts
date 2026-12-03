/** The message to show for a failed action: the error's own text, or `fallback` when it has none. */
export function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}
