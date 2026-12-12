/*
 * In-container encode driver for the comparator. Runs INSIDE a built media-encoding runtime image
 * (mounted at /compare/driver.cjs), so it exercises that image's exact ffmpeg / sharp / Node. It
 * calls the same pure transforms the worker calls and emits one JSON record per sample to stdout.
 *
 * Plain CJS on purpose: the production runtime image has no tsx/ts-node, so the in-container shim
 * cannot be TypeScript. It is deliberately dumb — encode, emit a NORMALIZED record (only the
 * fields the comparator compares, so the strict Zod schema owns the contract), and hard-exit
 * non-zero on ANY per-sample failure or a zero-success corpus. All comparison/validation logic
 * lives in the host-side TypeScript.
 *
 *   docker run --rm -e NODE_ENV=development \
 *     -v "$PWD/scripts/comparator/driver.cjs:/compare/driver.cjs:ro" \
 *     -v "$SAMPLES:/in:ro" -v "$OUT:/out" <image> node /compare/driver.cjs /in /out
 *
 * Exit: 0 = every sample encoded; 1 = ≥1 sample failed, a dir collision, an unwritable mount, a
 * missing rendition seam, or a zero-success corpus.
 *
 * The pure helpers (sampleDirName / assignDirs) are exported for host-side unit tests; main() runs
 * only when this file is executed directly.
 */
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const IN = process.argv[2] || '/in'
const OUT = process.argv[3] || '/out'

const VIDEO = new Set(['.mp4', '.mov', '.m4v', '.mpeg', '.qt'])
const AUDIO = new Set(['.mp3', '.m4a', '.wav', '.aac', '.flac', '.ogg'])
const IMAGE = new Set(['.heic', '.heif', '.jpg', '.jpeg', '.png', '.webp'])

function ar(x) {
  return x === undefined ? null : x
}

/**
 * Deterministic, collision-resistant output-directory name for one corpus entry. Derived from the
 * FULL filename (incl. extension) so `sample.mp3` and `sample.m4a` never share a directory, plus a
 * short hash of the exact original name so inputs that sanitize to the same string (e.g. "a b.mp4"
 * vs "a_b.mp4") still get distinct directories. Leading dots are neutralized so no hidden dirs.
 */
function sampleDirName(fileName) {
  const safe = fileName.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '_').slice(0, 80)
  const hash = crypto.createHash('sha1').update(fileName).digest('hex').slice(0, 8)
  return `${safe}-${hash}`
}

/**
 * Map every corpus file to its unique output-dir name, FAILING HARD on any collision (rather than
 * silently overwriting) — this is the explicit collision detection Finding #2 asks for.
 */
function assignDirs(files) {
  const byDir = new Map()
  const byFile = new Map()
  for (const f of files) {
    const dir = sampleDirName(f)
    if (byDir.has(dir)) {
      throw new Error(`sample directory collision: '${f}' and '${byDir.get(dir)}' both map to '${dir}'`)
    }
    byDir.set(dir, f)
    byFile.set(f, dir)
  }
  return byFile
}

/** Fail fast, with a clear diagnostic, if the bind-mounted output dir is not writable by this
 *  container's uid (Finding #6). The host makes the mount world-writable before running us. */
function assertWritable(dir) {
  const probe = path.join(dir, `.wtest-${process.pid}`)
  try {
    fs.writeFileSync(probe, 'ok')
    fs.rmSync(probe, { force: true })
  } catch (e) {
    const uid = typeof process.getuid === 'function' ? process.getuid() : '?'
    console.error(`driver: output mount '${dir}' is not writable by uid ${uid} (${(e && e.message) || e}). The comparator must make the bind mount writable before encoding.`)
    process.exit(1)
  }
}

async function main() {
  const video = require('/code/dist/encoders/video')
  const audio = require('/code/dist/encoders/audio')
  const image = require('/code/dist/encoders/image')

  // Finding #7: use the IMAGE's OWN default rendition ladder via its exported selector, so an image
  // that changes its own ladder is detected — never a host-supplied copy. selectRenditions() with
  // no args returns the full default ladder exactly as encode() selects it for an ordinary upload.
  if (typeof video.selectRenditions !== 'function') {
    console.error('driver: this image does not export selectRenditions (rebuild it from a commit that includes the selectRenditions export).')
    process.exit(1)
  }
  const renditions = video.selectRenditions()

  // Verify the mount is writable before doing any work (clear failure over a mid-encode ENOENT).
  assertWritable(OUT)

  const files = fs
    .readdirSync(IN)
    .filter((f) => !f.startsWith('.') && fs.statSync(path.join(IN, f)).isFile())
    .sort()

  // Assign unique output dirs up front; a collision throws here → caught below → non-zero exit.
  const dirByFile = assignDirs(files)

  let ok = 0
  const failures = []

  for (const f of files) {
    const ext = path.extname(f).toLowerCase()
    const dir = dirByFile.get(f)
    const outDir = path.join(OUT, dir)
    fs.mkdirSync(outDir, { recursive: true })
    // /in is read-only; extractPoster writes `${source}.png` beside the source, so copy in.
    const src = path.join(outDir, `_src${ext}`)
    fs.copyFileSync(path.join(IN, f), src)

    const t0 = process.hrtime.bigint()
    let kind = 'unknown'
    try {
      let record
      if (VIDEO.has(ext)) {
        kind = 'video'
        const hls = await video.transformToHls(src, outDir, renditions)
        const poster = await video.extractPoster(src, outDir)
        record = {
          result: {
            hls: {
              durationSec: hls.durationSec,
              aspectRatio: ar(hls.aspectRatio),
              // Normalize renditions to exactly the fields the comparator compares.
              renditions: hls.renditions.map((r) => ({
                name: r.name,
                width: r.width,
                height: r.height,
                bandwidth: r.bandwidth,
              })),
            },
            poster: { aspectRatio: ar(poster.aspectRatio) },
          },
        }
      } else if (AUDIO.has(ext)) {
        kind = 'audio'
        const a = await audio.transformAudio(src, path.join(outDir, 'audio.m4a'))
        record = { result: { durationSec: a.durationSec } }
      } else if (IMAGE.has(ext)) {
        kind = 'image'
        const im = await image.transformImageFile(src, path.join(outDir, 'image.webp'), {
          heic: ext === '.heic' || ext === '.heif',
        })
        record = { result: { aspectRatio: ar(im.aspectRatio) } }
      } else {
        // Unsupported input placed in the corpus is a FAILURE, not a silent skip.
        throw new Error(`unsupported extension '${ext}'`)
      }
      const ms = Math.round(Number(process.hrtime.bigint() - t0) / 1e6)
      for (const p of fs.readdirSync(outDir)) {
        if (p.startsWith('_src')) fs.rmSync(path.join(outDir, p), { force: true })
      }
      // `dir` is emitted so the host compares against exactly this directory (never re-derived).
      console.log(JSON.stringify({ file: f, dir, kind, ms, result: record.result }))
      ok++
    } catch (e) {
      const error = String((e && e.message) || e)
      console.log(JSON.stringify({ file: f, kind, error }))
      failures.push(`${f} (${error})`)
    }
  }

  if (failures.length > 0) {
    console.error(`driver: ${failures.length} sample(s) failed: ${failures.join('; ')}`)
    process.exitCode = 1
  } else if (ok === 0) {
    console.error('driver: no samples encoded (empty corpus)')
    process.exitCode = 1
  }
}

module.exports = { sampleDirName, assignDirs }

if (require.main === module) {
  main().catch((e) => {
    console.error(e && e.stack ? e.stack : String(e))
    process.exit(1)
  })
}
