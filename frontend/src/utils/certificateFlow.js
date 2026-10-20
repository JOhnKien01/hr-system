// ---------------------------------------------------------------
// Shared word-flow layout for the certificate PDFs (COE + COS).
//
// A paragraph is a list of words: { text, bold, group }. `bold`
// marks a value the HR officer entered; `group` marks words that
// belong to a fill-in blank (the name / position), which get the
// form rule drawn underneath.
//
// Plain greedy word wrap: a word that does not fit on the current
// line moves to the next line on its own — nothing is glued, so the
// break points follow the text length exactly.
// ---------------------------------------------------------------

import { rgb } from "pdf-lib";

// Greedy word wrap; shrinks the size until the text fits maxLines.
export function layoutParagraph(
  words,
  { x, right, size = 12, minSize = 8, measure, maxLines = Infinity }
) {
  let currentSize = size;
  let lines = wrapWords(words, { x, right, size: currentSize, measure });

  while (lines.length > maxLines && currentSize > minSize) {
    currentSize -= 0.5;
    lines = wrapWords(words, { x, right, size: currentSize, measure });
  }

  return { lines, size: currentSize };
}

function wrapWords(words, { x, right, size, measure }) {
  const lines = [[]];
  let cursor = x;

  words.forEach((word) => {
    const wordWidth = measure(word.text, size, Boolean(word.bold));
    const line = lines[lines.length - 1];
    const gap = line.length ? measure(" ", size, Boolean(word.bold)) : 0;

    if (line.length && cursor + gap + wordWidth > right) {
      lines.push([]);
      cursor = x;
      lines[lines.length - 1].push(word);
      cursor += wordWidth;
      return;
    }

    line.push(word);
    cursor += gap + wordWidth;
  });

  return lines;
}

// Draws the wrapped lines on their baselines and the form rule under
// every group of blank words.
export function drawParagraph(
  page,
  { lines, size, x, y, lineHeight, measure, font, boldFont }
) {
  lines.forEach((lineWords, index) => {
    const baseline = y - index * lineHeight;
    let cursor = x;

    lineWords.forEach((word, wordIndex) => {
      if (wordIndex) cursor += measure(" ", size, Boolean(word.bold));

      word.start = cursor;
      page.drawText(word.text, {
        x: cursor,
        y: baseline,
        size,
        font: word.bold ? boldFont : font,
      });
      cursor += measure(word.text, size, Boolean(word.bold));
      word.end = cursor;
    });

    // Form rule under the name/position blank.
    let wordIndex = 0;
    while (wordIndex < lineWords.length) {
      if (!lineWords[wordIndex].group) {
        wordIndex += 1;
        continue;
      }

      let last = wordIndex;
      while (
        last + 1 < lineWords.length &&
        lineWords[last + 1].group === lineWords[wordIndex].group
      ) {
        last += 1;
      }

      page.drawRectangle({
        x: lineWords[wordIndex].start,
        y: baseline - 2.3,
        width: lineWords[last].end - lineWords[wordIndex].start,
        height: 0.8,
        color: rgb(0, 0, 0),
      });

      wordIndex = last + 1;
    }
  });
}

// Splits text into word entries appended to `target`.
export function addWords(target, text, bold, group = null) {
  String(text)
    .split(/\s+/)
    .filter(Boolean)
    .forEach((word) => target.push({ text: word, bold, group }));
}
