export function hot(x) {
  const a = (x ^ 7) | 0;
  const b = ((a ^ (x >>> 2)) * 5 + 7) | 0;
  const c = ((b + a) ^ (x << 1)) | 0;
  return (a + b + c) | 0;
}
