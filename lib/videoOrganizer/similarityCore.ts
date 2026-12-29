export function similarityPercent(first: readonly number[], second: readonly number[]): number {
  if (first.length === 0 || first.length !== second.length) return 0;
  const totalDifference = first.reduce((sum, value, index) => sum + Math.abs(value - second[index]), 0);
  return Math.max(0, Math.min(100, (1 - totalDifference / (first.length * 255)) * 100));
}
