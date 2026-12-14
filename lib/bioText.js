// lib/bioText.js
//
// Profile bios are plain text. Line breaks and blank lines are kept, so a
// bio can have paragraphs (shown with white-space: pre-line in .pp-bio).
// No formatting: bios are written by anyone and shown on public pages, and
// plain text can't carry links or scripts.

export const BIO_MAX = 500;

// Tidies a bio before it's saved: Windows line endings to plain ones, no
// spaces trailing a line, no more than one blank line in a row, nothing
// blank at the start or end, and never over BIO_MAX characters.
export function cleanBio(text) {
  return (text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, BIO_MAX);
}
