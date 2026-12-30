import { Text, View } from '@react-pdf/renderer'
import type { ComponentProps } from 'react'
import type { FontWeight } from './fonts'
import type { Measurer } from './measure'

/** Text of one weight inside a paragraph. */
export type Run = { text: string; weight?: FontWeight }

type Word = { text: string; weight: FontWeight; space: boolean }

/** A word cut into pieces that fit `width`: a link or a code can be wider than a whole line. */
const cutToFit = (measure: Measurer, word: Word, size: number, width: number): Word[] => {
  if (measure(word.text, size, word.weight) <= width) return [word]
  const pieces: Word[] = []
  let text = ''
  for (const char of word.text) {
    if (text && measure(text + char, size, word.weight) > width) {
      pieces.push({ ...word, text })
      text = ''
    }
    text += char
  }
  // A piece starts its own line, as if after a space.
  return [...pieces, { ...word, text }].map((piece, index) => (index ? { ...piece, space: true } : piece))
}

/** Lines of runs that fit `width` at `size`, broken at spaces; a word wider than a whole line is cut. */
export const breakLines = (measure: Measurer, runs: Run[], size: number, width: number): Run[][] => {
  const words: Word[] = []
  let pendingSpace = false
  for (const run of runs) {
    const weight = run.weight ?? 400
    for (const piece of run.text.split(/( +)/)) {
      if (piece === '') continue
      if (piece.trim() === '') pendingSpace = true
      else {
        words.push({ text: piece, weight, space: pendingSpace })
        pendingSpace = false
      }
    }
  }
  const lines: Word[][] = []
  let used = 0
  for (const word of words.flatMap((entry) => cutToFit(measure, entry, size, width - 0.5))) {
    const wordWidth = measure(word.text, size, word.weight)
    const gap = word.space ? measure(' ', size, word.weight) : 0
    const line = lines[lines.length - 1]
    // Half a point of slack: the line must fit however react-pdf rounds its own measure.
    if (!line || (word.space && used + gap + wordWidth > width - 0.5)) {
      lines.push([{ ...word, space: false }])
      used = wordWidth
    } else {
      line.push(word)
      used += gap + wordWidth
    }
  }
  // No last line of a single word: it takes the word before it for company, when the line above can spare it.
  const last = lines[lines.length - 1]
  const above = lines[lines.length - 2]
  if (last && above && last.length === 1 && above.length > 3 && above[above.length - 1].space) {
    const moved = above.pop() as Word
    last[0] = { ...last[0], space: true }
    last.unshift({ ...moved, space: false })
  }
  // Words of one style become one run again, with their spaces.
  return lines.map((line) =>
    line.reduce<Run[]>((merged, word) => {
      const run = merged[merged.length - 1]
      const text = `${word.space ? ' ' : ''}${word.text}`
      if (run?.weight === word.weight) run.text += text
      else merged.push({ text, weight: word.weight })
      return merged
    }, [])
  )
}

type LinesProps = {
  measure: Measurer
  children: string | Run[]
  width: number
  style: Extract<ComponentProps<typeof Text>['style'], { fontSize?: unknown }> & { fontSize: number }
}

/**
 * A paragraph, broken into lines here and handed to react-pdf one line at a time. react-pdf breaks text as if it were
 * justified: it takes a line that is a little too long and tightens its spaces, also in ragged text.
 */
export const Lines = ({ measure, children, width, style }: LinesProps) => (
  <View style={{ width }}>
    {breakLines(measure, typeof children === 'string' ? [{ text: children }] : children, style.fontSize, width).map(
      (line, index) => (
        <Text key={index} style={style}>
          {line.map((run, at) => (
            <Text key={at} style={{ fontWeight: run.weight }}>
              {run.text}
            </Text>
          ))}
        </Text>
      )
    )}
  </View>
)
