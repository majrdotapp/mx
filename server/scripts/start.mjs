// Starts all of MX on this computer with one command: `yarn start`.
// It is safe to run again: each step keeps the work that is already done.
//
// The steps, in order:
// 1. Check Node.js 20, Docker, and the ports.
// 2. Make the local secrets (`yarn setup`).
// 3. Start sign-in (Supabase Auth, from ../identity).
// 4. Start Postgres, Redis, MinIO, and the media encoder (`yarn docker`).
// 5. Make the database tables and the demo data.
// 6. Start the web app, the API, and the worker (`yarn dev`). This step keeps
//    running until you press Control-C.
//
// To stop the rest after Control-C, run `yarn stop`. README.md, "Get started",
// explains each step.
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const identityDir = join(serverDir, '..', 'identity')
const DEV_PID_FILE = join(serverDir, '.redwood', 'mx-dev.pid')
const supabase = ['--yes', 'supabase@2.118.0']

const WEB_URL = 'http://localhost:3000'
const API_URL = 'http://localhost:3001/graphql'

// Each port, and the program that uses it. A port that one of our own Docker
// containers uses is correct: that service already runs.
const PORTS = [
  [3000, 'the web app'],
  [3001, 'the API'],
  [5432, 'Postgres'],
  [6379, 'Redis'],
  [8080, 'the media encoder'],
  [9000, 'MinIO'],
  [9001, 'the MinIO console'],
  [54321, 'sign-in (Supabase Auth)'],
  [54322, 'the sign-in database'],
]
// The containers from server/docker-compose.yml (project "mx") and from
// identity/supabase/config.toml (project_id "mx-identity").
const isOurContainer = (name) =>
  name.startsWith('mx-') || name.endsWith('_mx-identity')

const step = (text) => console.log(`\n==> ${text}`)
const fail = (text) => {
  console.error(`\nMX did not start.\n${text}`)
  process.exit(1)
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const run = (command, args, { cwd = serverDir, quiet = false } = {}) =>
  spawnSync(command, args, {
    cwd,
    stdio: quiet ? 'pipe' : 'inherit',
    encoding: 'utf8',
  })

const mustRun = (command, args, hint, options) => {
  const result = run(command, args, options)
  if (result.status !== 0)
    fail(`This command failed: ${[command, ...args].join(' ')}\n${hint}`)
}

const portInUse = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port })
    const done = (inUse) => {
      socket.destroy()
      resolve(inUse)
    }
    socket.setTimeout(500, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })

// Maps each published host port to the name of the Docker container that uses it.
// Docker shows one port as "0.0.0.0:5432->5432/tcp" and a range as
// "0.0.0.0:9000-9001->9000-9001/tcp".
const dockerPorts = () => {
  const result = run('docker', ['ps', '--format', '{{.Names}}\t{{.Ports}}'], {
    quiet: true,
  })
  const owners = new Map()
  for (const line of (result.stdout ?? '').split('\n')) {
    const [name, ports = ''] = line.split('\t')
    for (const match of ports.matchAll(/:(\d+)(?:-(\d+))?->/g)) {
      const first = Number(match[1])
      const last = Number(match[2] ?? match[1])
      for (let port = first; port <= last; port++) owners.set(port, name)
    }
  }
  return owners
}

const answers = async (url) => {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) })
    return true
  } catch {
    return false
  }
}

// 1. Checks
step('Check Node.js, Docker, and the ports')

const nodeMajor = process.versions.node.split('.')[0]
if (nodeMajor !== '20') {
  fail(
    `MX needs Node.js 20. This computer runs Node.js ${process.versions.node}.\n` +
      'Run `nvm use` in the server folder, or install Node.js 20. Then run `yarn install` and `yarn start` again.'
  )
}

const docker = run('docker', ['info'], { quiet: true })
if (docker.error)
  fail(
    'Docker is not installed. Install Docker Desktop (macOS) or Docker Engine (Linux).'
  )
if (docker.status !== 0)
  fail(
    'Docker does not answer. Start Docker Desktop, and then run `yarn start` again.'
  )

const owners = dockerPorts()
const conflicts = []
for (const [port, use] of PORTS) {
  if (!(await portInUse(port))) continue
  const owner = owners.get(port)
  if (owner && isOurContainer(owner)) continue
  conflicts.push(
    owner
      ? `- Port ${port} (${use}): the Docker container "${owner}" uses it. To stop it, run: docker stop ${owner}`
      : `- Port ${port} (${use}): another program uses it. To find it, run: lsof -nP -iTCP:${port} -sTCP:LISTEN`
  )
}
if (conflicts.length > 0) {
  fail(
    `MX needs these ports, but other programs use them:\n${conflicts.join(
      '\n'
    )}\n` +
      'If MX already runs in another terminal, use that one. Otherwise stop each program, and then run `yarn start` again.'
  )
}

// `yarn doctor` runs only the checks above, and starts nothing.
if (process.argv.includes('--check')) {
  const has = (command) => !run('which', [command], { quiet: true }).status
  console.log(
    '\nNode.js, Docker, and the ports are ready. Run `yarn start` to start MX.'
  )
  console.log('\nFor the iPhone app (macOS only, optional):')
  console.log(
    `- Xcode: ${
      has('xcodebuild')
        ? 'installed'
        : 'not found. Install Xcode from the Mac App Store.'
    }`
  )
  console.log(
    `- XcodeGen: ${
      has('xcodegen') ? 'installed' : 'not found. Run: brew install xcodegen'
    }`
  )
  process.exit(0)
}

// 2. Local secrets
step('Make the local secrets')
mustRun(
  process.execPath,
  [join(serverDir, 'scripts', 'setup.mjs')],
  'Read the error above.'
)

// 3. Sign-in
step(
  'Start sign-in (Supabase Auth). The first time, this downloads about 2.5 GB.'
)
const supabaseStatus = run(
  'npx',
  [...supabase, 'status', '--workdir', identityDir],
  { quiet: true }
)
if (supabaseStatus.status === 0) {
  console.log('Sign-in already runs.')
} else {
  mustRun(
    'npx',
    [...supabase, 'start', '--workdir', identityDir],
    'Make sure that Docker runs. Then run `yarn start` again.'
  )
}

// 4. Databases, file storage, and the encoder
step(
  'Start Postgres, Redis, MinIO, and the media encoder. The first build takes 5 to 10 minutes.'
)
mustRun(
  'yarn',
  ['docker'],
  'Run `docker compose ps` in the server folder to see which service failed.'
)

let postgresReady = false
for (let attempt = 0; attempt < 60 && !postgresReady; attempt++) {
  postgresReady =
    run(
      'docker',
      ['compose', 'exec', '-T', 'appdb', 'pg_isready', '-U', 'postgres'],
      { quiet: true }
    ).status === 0
  if (!postgresReady) await sleep(1000)
}
if (!postgresReady)
  fail(
    'Postgres did not start in 60 seconds. Run `docker compose logs appdb` in the server folder.'
  )

// 5. Tables and demo data
step('Make the database tables')
mustRun('yarn', ['rw', 'prisma', 'migrate', 'deploy'], 'Read the error above.')

step('Add the demo data')
// A new install has no Prisma client yet, and the seed needs one.
mustRun('yarn', ['rw', 'prisma', 'generate'], 'Read the error above.', {
  quiet: true,
})
// The seed skips the rows that it already added, so it is safe to run again.
mustRun('yarn', ['rw', 'exec', 'seed'], 'Read the error above.')

// 6. Web app, API, and worker
step('Start the web app, the API, and the worker')
// `yarn dev` runs in its own process group, so that one signal stops the web
// app, the API, and the worker together. A stop signal to this process goes
// to the whole group. `yarn stop` reads the group id from DEV_PID_FILE.
// stdin is closed: a process group that is not in the foreground stops when
// it reads the terminal, and nodemon reads stdin.
const dev = spawn('yarn', ['dev'], {
  cwd: serverDir,
  stdio: ['ignore', 'inherit', 'inherit'],
  detached: true,
})
mkdirSync(dirname(DEV_PID_FILE), { recursive: true })
writeFileSync(DEV_PID_FILE, String(dev.pid))
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.on(signal, () => {
    try {
      process.kill(-dev.pid, signal)
    } catch {
      // The group already stopped.
    }
  })
dev.on('exit', (code) => {
  rmSync(DEV_PID_FILE, { force: true })
  process.exit(code ?? 0)
})

for (let attempt = 0; attempt < 300; attempt++) {
  if ((await answers(WEB_URL)) && (await answers(API_URL))) {
    console.log(
      [
        '',
        '==> MX is running.',
        `    Open ${WEB_URL}`,
        '    Sign in with the phone number 2015550123 and the code 123456.',
        '    To stop MX, press Control-C, or run `yarn stop` in another terminal.',
        '',
      ].join('\n')
    )
    break
  }
  if (attempt === 299) {
    console.log(
      `\n==> ${WEB_URL} does not answer after 5 minutes. Read the output above for errors.`
    )
  }
  await sleep(1000)
}
