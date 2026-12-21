/** Disciplines pratiquées : sans vides ni doublons (casse ignorée), 20 au plus. */
export function cleanDisciplines(list: string[] | undefined): string[] {
  const seen = new Set<string>();
  return (list ?? []).map((d) => d.trim()).filter((d) => d && !seen.has(d.toLowerCase()) && !!seen.add(d.toLowerCase())).slice(0, 20);
}
