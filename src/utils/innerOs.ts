export interface ParsedReply {
  innerOs: string
  spoken: string
  hasOpenOs: boolean
}

const OPEN_TAG_RE = /\[OS\]|<os>|【內心戲】|【内心戏】/i
const CLOSE_TAG_RE = /\[\/OS\]|<\/os>|【\/內心戲】|【\/内心戏】/i

/**
 * Splits assistant output into hidden inner monologue (偷看內心戲 OS) and spoken text.
 * Handles partial streaming chunks gracefully without leaking partial closing tags.
 */
export function parseInnerOs(raw: string, nativeReasoning = ''): ParsedReply {
  const nativeClean = nativeReasoning.trim()
  const osParts: string[] = nativeClean ? [nativeClean] : []
  const spokenParts: string[] = []
  let remaining = raw || ''
  let hasOpenOs = false

  while (remaining.length > 0) {
    const openMatch = OPEN_TAG_RE.exec(remaining)
    if (!openMatch) {
      const tail = remaining.trim()
      if (tail) spokenParts.push(tail)
      break
    }

    const before = remaining.slice(0, openMatch.index).trim()
    if (before) spokenParts.push(before)

    const afterOpen = remaining.slice(openMatch.index + openMatch[0].length)
    const closeMatch = CLOSE_TAG_RE.exec(afterOpen)

    if (!closeMatch) {
      const partialOs = afterOpen.replace(/\[\/?O?S?$/i, '').trim()
      if (partialOs && !osParts.includes(partialOs)) {
        osParts.push(partialOs)
      }
      hasOpenOs = true
      break
    }

    const osBody = afterOpen.slice(0, closeMatch.index).trim()
    if (osBody && !osParts.includes(osBody)) {
      osParts.push(osBody)
    }
    remaining = afterOpen.slice(closeMatch.index + closeMatch[0].length)
  }

  return {
    innerOs: osParts.join('\n\n').trim(),
    spoken: spokenParts.join('\n\n').trim(),
    hasOpenOs,
  }
}
