// Deletes the local MX data, so the next `yarn start` begins again with only
// the demo data: `yarn reset --yes`.
//
// It deletes the database, the stored files (MinIO), the job queue (Redis),
// and the sign-in accounts (Supabase). It keeps the code, your changes, and the
// local secrets in server/.env.
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const identityDir = join(serverDir, '..', 'identity')

if (!process.argv.includes('--yes')) {
  console.log(
    'This deletes all local MX data: the database, the uploaded files, the job queue, and the sign-in accounts.\n' +
      'It keeps the code and server/.env. It cannot be undone.\n\n' +
      'To continue, run: yarn reset --yes'
  )
  process.exit(1)
}

const answers = async (url) => {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) })
    return true
  } catch {
    return false
  }
}
if (
  (await answers('http://localhost:3000')) ||
  (await answers('http://localhost:3001/graphql'))
) {
  console.error(
    'MX is running. Run `yarn stop` first, and then run `yarn reset --yes` again.'
  )
  process.exit(1)
}

const run = (command, args, cwd) => {
  console.log(`\n==> ${[command, ...args].join(' ')}`)
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
  if (result.status !== 0) {
    console.error(
      `\nThis command failed: ${[command, ...args].join(
        ' '
      )}. Read the error above.`
    )
    process.exit(1)
  }
}

run('docker', ['compose', 'down', '--volumes', '--remove-orphans'], serverDir)
run(
  'npx',
  [
    '--yes',
    'supabase@2.118.0',
    'stop',
    '--no-backup',
    '--workdir',
    identityDir,
  ],
  serverDir
)

console.log(
  '\nThe local data is deleted. Run `yarn start` to start MX with the demo data.'
)
