// The quick filter of a list: the query is cut at spaces and every part must be somewhere in the text, in any order
// and case — "flash 3.8" finds "gemini-3.8-flash".
export function matchesParts(query: string, text: string): boolean {
  const where = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(part => part !== '').every(part => where.includes(part));
}
