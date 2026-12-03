type Searchable = { readonly id: string; readonly name: string }

const normalize = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/-/g, '')

/** ID・名前の部分一致 (NFKC 正規化・大文字小文字無視・ハイフン無視、空白区切りは AND) */
export const searchBooths = <T extends Searchable>(booths: readonly T[], query: string): T[] => {
  const tokens = normalize(query).split(/\s+/).filter((t) => t !== '')
  if (tokens.length === 0) return [...booths]
  return booths.filter((b) => {
    const haystack = normalize(`${b.id} ${b.name}`)
    return tokens.every((t) => haystack.includes(t))
  })
}
