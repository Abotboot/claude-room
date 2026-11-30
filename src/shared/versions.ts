/**
 * Compares two plain release versions ("1.2.3"). Anything after a "-" or "+" is ignored, and
 * a part that is not a number counts as 0, so an odd version.txt never throws.
 * Returns a negative number when a is older, 0 when they match, positive when a is newer.
 */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    v
      .trim()
      .replace(/[-+].*$/, '')
      .split('.')
      .map((p) => (/^\d+$/.test(p) ? Number(p) : 0));
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
