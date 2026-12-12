// Stops MX: the web app, the API, and the worker that `yarn start` started,
// then the databases, the file storage, the encoder, and sign-in. The data
// stays. To delete it, run `yarn reset --yes`.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const devPidFile = join(serverDir, '.redwood', 'mx-dev.pid')

if (existsSync(devPidFile)) {
  const pid = Number(readFileSync(devPidFile, 'utf8'))
  // After a restart of the computer, the file can name another program.
  // Stop the group only if its first process is still `yarn dev`.
  const leader =
    spawnSync('ps', ['-p', String(pid), '-o', 'command='], {
      encoding: 'utf8',
    }).stdout ?? ''
  if (/yarn/.test(leader) && /\bdev\b/.test(leader)) {
    try {
      process.kill(-pid, 'SIGTERM')
      console.log('Stopped the web app, the API, and the worker.')
    } catch {
      // They already stopped.
    }
  }
  rmSync(devPidFile, { force: true })
}

const run = (command, args) =>
  spawnSync(command, args, { cwd: serverDir, stdio: 'inherit' }).status ?? 1

const status = run('docker', ['compose', 'down'])
if (status !== 0) process.exit(status)
process.exit(
  run('npx', [
    '--yes',
    'supabase@2.118.0',
    'stop',
    '--workdir',
    join(serverDir, '..', 'identity'),
  ])
)
