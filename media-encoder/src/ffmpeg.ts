/**
 * Shared fluent-ffmpeg factory. Binaries are resolved from PATH (the Docker image
 * copies static ffmpeg/ffprobe), or from FFMPEG_PATH / FFPROBE_PATH if set.
 *
 * All input handling is hardened here, in ONE place, because the bytes ffmpeg opens are
 * ultimately untrusted end-user media:
 *  - `hardenedInput()` restricts the input `-protocol_whitelist` so a crafted source that is
 *    really a playlist/manifest can't make ffmpeg fetch remote URLs (SSRF).
 *  - `runWithTimeout()` kills a hung ffmpeg run so a crafted input can't pin the worker.
 *  - `ffprobe()` runs over execFile with a real timeout+SIGKILL (fluent-ffmpeg's own ffprobe
 *    gives no handle to kill a hung probe).
 * Encoders MUST build inputs via `hardenedInput` and run via `runWithTimeout` — never call
 * `ffmpeg(source)` and `.run()` directly.
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import ffmpeg from 'fluent-ffmpeg'

import { config } from './config'

if (config.ffmpegPath) ffmpeg.setFfmpegPath(config.ffmpegPath)
if (config.ffprobePath) ffmpeg.setFfprobePath(config.ffprobePath)

const execFileAsync = promisify(execFile)

/**
 * Protocols ffmpeg/ffprobe may use on an input. `file` is required to open the local scratch
 * file we downloaded; `crypto`/`data` are harmless in-process. Everything network-facing
 * (http/https/tcp/udp/rtp/rtmp/hls/concat/subfile/…) is EXCLUDED, so a source that is really
 * a playlist/manifest can't make ffmpeg reach out over the network (SSRF). The remaining
 * `file:`-via-playlist LFI vector is closed by the pre-decode content sniff (see mediaGuard),
 * since `file` can't be dropped from the whitelist without breaking normal inputs.
 */
export const PROTOCOL_WHITELIST = 'file,crypto,data'

/**
 * Build an ffmpeg command whose input has the protocol whitelist applied. Every encoder must
 * construct its input through this rather than calling `ffmpeg(source)` directly.
 */
export function hardenedInput(source: string): ffmpeg.FfmpegCommand {
  return ffmpeg(source).inputOptions(['-protocol_whitelist', PROTOCOL_WHITELIST])
}

/**
 * Run a prepared ffmpeg command with a wall-clock timeout. `trigger` starts the command
 * AFTER the end/error handlers are attached — default `.run()`, or e.g. `.screenshots(...)`
 * for the poster path. On timeout the child is SIGKILLed and the promise rejects; without
 * this a crafted input that makes ffmpeg hang would pin the worker slot forever (no
 * 'end'/'error' ever fires). On ffmpeg error the message carries stderr (kept out of caller
 * callbacks upstream, but useful in worker logs).
 */
export function runWithTimeout(
  command: ffmpeg.FfmpegCommand,
  label: string,
  trigger: () => void = () => command.run()
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn()
    }
    const timer = setTimeout(() => {
      finish(() => {
        command.kill('SIGKILL')
        reject(
          new Error(`${label} exceeded ${config.limits.ffmpegTimeoutMs}ms and was killed`)
        )
      })
    }, config.limits.ffmpegTimeoutMs)

    command
      .on('end', () => finish(resolve))
      .on('error', (err: Error, _stdout?: string | null, stderr?: string | null) =>
        finish(() => reject(new Error(err.message + (stderr ? `\n${stderr}` : ''))))
      )
    trigger()
  })
}

/**
 * Probe a local media file. Reimplemented over execFile (not fluent-ffmpeg's `.ffprobe()`)
 * so a hung probe is actually killed: fluent-ffmpeg only settles when the spawned ffprobe
 * exits and exposes no handle to kill it. execFile's `timeout` + SIGKILL guarantee
 * termination. Same protocol whitelist as encoding; returns the same JSON shape callers
 * already consume (`streams[]` + `format`).
 */
export async function ffprobe(source: string): Promise<ffmpeg.FfprobeData> {
  const bin = config.ffprobePath || 'ffprobe'
  const args = [
    '-v', 'error',
    '-protocol_whitelist', PROTOCOL_WHITELIST,
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    source,
  ]
  let stdout: string
  try {
    ;({ stdout } = await execFileAsync(bin, args, {
      timeout: config.limits.ffprobeTimeoutMs,
      killSignal: 'SIGKILL',
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    }))
  } catch (err) {
    const e = err as NodeJS.ErrnoException & { killed?: boolean; stderr?: string }
    if (e.killed) {
      throw new Error(`ffprobe timed out after ${config.limits.ffprobeTimeoutMs}ms`)
    }
    throw new Error(`ffprobe failed: ${e.stderr?.toString().trim() || e.message}`)
  }
  return JSON.parse(stdout) as ffmpeg.FfprobeData
}

export default ffmpeg
