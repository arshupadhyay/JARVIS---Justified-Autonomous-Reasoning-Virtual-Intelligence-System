/**
 * Cleans assistant text before sending to ElevenLabs or Browser Speech Synthesis:
 * - Removes code blocks and raw URLs
 * - Converts markdown links [label](url) to label
 * - Strips markdown syntax symbols while preserving natural punctuation
 */
export function cleanTextForSpeech(rawText: string): string {
  return rawText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[`*_~#>]+/g, '')
    .replace(/^\s*[-+•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits cleaned text into natural spoken segments of approximately maxChars (~500 chars),
 * breaking cleanly on sentence boundaries whenever possible.
 */
export function splitSpeechSegments(rawText: string, maxChars = 480): string[] {
  const cleaned = cleanTextForSpeech(rawText);
  if (!cleaned) {
    return [];
  }

  if (cleaned.length <= maxChars) {
    return [cleaned];
  }

  const sentences = cleaned.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [cleaned];
  const segments: string[] = [];
  let current = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if (sentence.length > maxChars) {
      if (current) {
        segments.push(current.trim());
        current = '';
      }
      // Split overly long sentence on word boundaries.
      const words = sentence.split(/\s+/);
      let chunk = '';
      for (const word of words) {
        if ((chunk + ' ' + word).trim().length > maxChars) {
          if (chunk) segments.push(chunk.trim());
          chunk = word;
        } else {
          chunk = chunk ? `${chunk} ${word}` : word;
        }
      }
      if (chunk) {
        current = chunk;
      }
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) segments.push(current.trim());
      current = sentence;
    }
  }

  if (current.trim()) {
    segments.push(current.trim());
  }

  return segments;
}
