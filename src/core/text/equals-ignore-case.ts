/** AL keywords and identifiers are case-insensitive; compare them only through this helper. */
export function equalsIgnoreCase(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}
