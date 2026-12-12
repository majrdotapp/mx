/* eslint-env node */
// Vite serves a `.md` import as a raw string — see the tou.md import in
// TermsOfUsePage. Jest has no equivalent loader, so it hands the file to
// babel and a markdown `**bold**` throws a SyntaxError before the suite runs.
// Return the file contents as a string module instead.
module.exports = {
  process(sourceText) {
    return { code: `module.exports = ${JSON.stringify(sourceText)};` }
  },
}
