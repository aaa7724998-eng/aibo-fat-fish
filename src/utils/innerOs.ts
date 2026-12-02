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
  const text = raw || ''
  const openMatch = OPEN_TAG_RE.exec(text)

  if (!openMatch) {
    return {
      innerOs: nativeClean,
      spoken: text.trim(),
      hasOpenOs: false,
    }
  }

  const before = text.slice(0, openMatch.index).trim()
  const afterOpen = text.slice(openMatch.index + openMatch[0].length)
  const closeMatch = CLOSE_TAG_RE.exec(afterOpen)

  if (!closeMatch) {
    // Still streaming inside [OS]...
    const partialOs = afterOpen.replace(/\[\/?O?S?$/i, '').trim()
    const combinedOs = [nativeClean, partialOs].filter(Boolean).join('\n\n')
    return {
      innerOs: combinedOs,
      spoken: before,
      hasOpenOs: true,
    }
  }

  const osBody = afterOpen.slice(0, closeMatch.index).trim()
  const afterClose = afterOpen.slice(closeMatch.index + closeMatch[0].length).trim()
  const spoken = [before, afterClose].filter(Boolean).join('\n\n').trim()
  const combinedOs = [nativeClean, osBody].filter(Boolean).join('\n\n')

  return {
    innerOs: combinedOs,
    spoken,
    hasOpenOs: false,
  }
}
