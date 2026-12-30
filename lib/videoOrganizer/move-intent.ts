export async function moveAfterPersistingIntent<TResult>(
  persistIntent: () => Promise<void>,
  moveOriginal: () => Promise<TResult>,
): Promise<TResult> {
  await persistIntent();
  return moveOriginal();
}
