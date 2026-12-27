// Expensive cells are considered for publication first.
export function reverseDelete(options, possible) {
  const hidden = new Set(options)
  if (!possible(hidden)) return null
  for (const id of options) {
    hidden.delete(id)
    if (!possible(hidden)) hidden.add(id)
  }
  return hidden
}
