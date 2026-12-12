/* eslint-env node, es2021 */
// More info at https://redwoodjs.com/docs/project-configuration-dev-test-build

const fs = require('fs')
const path = require('path')

/**
 * Jest ignores everything in node_modules by default, so an ES-module-only
 * dependency reaches babel untouched and throws `SyntaxError: Unexpected token
 * 'export'` before a single assertion runs. That is why the web suite was never
 * wired into CI: two suites died on it, and a suite nobody runs is a suite that
 * rots.
 *
 * The list is computed rather than hand-written. Enumerating the packages by
 * name means the next transitive ES-module dependency breaks the suite again and
 * somebody quietly skips it — the react-markdown import chain alone pulls in
 * dozens. Reading `type: "module"` off each package.json costs ~110ms once per
 * worker and stays correct on its own.
 */
const esmOnlyPackages = (dir, scope = '', seen = new Set()) => {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return seen
  }
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    if (entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    // Scoped packages nest one level deeper (@scope/name).
    if (entry.name.startsWith('@') && !scope) {
      esmOnlyPackages(full, `${entry.name}/`, seen)
      continue
    }
    try {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(full, 'package.json'), 'utf8')
      )
      if (pkg.type === 'module') seen.add(scope + entry.name)
    } catch {
      // No readable package.json — not a package, so nothing to transform.
    }
    // A hoisted CJS copy at the root does not mean the copy a dependency
    // actually resolves is CJS: unified resolves is-plain-obj@4 (ESM) from its
    // OWN nested node_modules while a CJS v3 sits at the root. Miss these and
    // the pattern looks right and still lets an ES module through.
    esmOnlyPackages(path.join(full, 'node_modules'), '', seen)
  }
  return seen
}

const escapeForRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const transformable = [
  ...esmOnlyPackages(path.resolve(__dirname, '../node_modules')),
].map(escapeForRegExp)

const config = {
  rootDir: '../',
  preset: '@redwoodjs/testing/config/jest/web',
  transformIgnorePatterns: transformable.length
    ? [`node_modules/(?!(${transformable.join('|')})/)`]
    : ['node_modules/'],
  // Jest merges `transform` with the preset's and concatenates
  // `setupFilesAfterEnv`, so these add to the Redwood defaults rather than
  // replacing them.
  transform: {
    '\\.md$': '<rootDir>/web/config/jest.rawTransformer.js',
  },
  setupFilesAfterEnv: ['<rootDir>/web/config/jest.setup.js'],
}

module.exports = config
