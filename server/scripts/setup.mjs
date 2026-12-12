// Makes the local secrets for MX. Run it once per machine with `yarn setup`.
// It is safe to run again: it keeps each value that is already set.
//
// It writes:
// - server/.env: API_KEY_SIGNING_SECRET, FILEDROP_WEBHOOK_TOKEN,
//   MEDIA_ENCODING_SERVICE_TOKEN, and MEDIA_ENCODING_CALLBACK_SECRET.
// - identity/supabase/signing_keys.json: the ES256 private key that local
//   Supabase signs access tokens with.
//
// Never commit either file. Both are in .gitignore.
import {
  createHmac,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
} from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const envPath = join(serverDir, '.env')
const keysPath = join(
  serverDir,
  '..',
  'identity',
  'supabase',
  'signing_keys.json'
)
const show = (path) => relative(process.cwd(), path)

const newSecret = () => randomBytes(32).toString('hex')

// The MinIO upload webhook sends this token, and api/src/functions/filedrop
// checks it with jwt.verify and API_KEY_SIGNING_SECRET. So sign it as HS256.
const signJwt = (payload, key) => {
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const unsigned = `${part({ alg: 'HS256', typ: 'JWT' })}.${part(payload)}`
  const signature = createHmac('sha256', key)
    .update(unsigned)
    .digest('base64url')
  return `${unsigned}.${signature}`
}

// 1. server/.env
const lines = existsSync(envPath)
  ? readFileSync(envPath, 'utf8').replace(/\n$/, '').split('\n')
  : []
const get = (name) => {
  const line = lines.find((l) => l.startsWith(`${name}=`))
  return (
    line
      ?.slice(name.length + 1)
      .trim()
      .replace(/^"(.*)"$/, '$1') || undefined
  )
}
const added = []
const set = (name, value) => {
  const index = lines.findIndex((l) => l.startsWith(`${name}=`))
  if (index >= 0) lines[index] = `${name}=${value}`
  else lines.push(`${name}=${value}`)
  added.push(name)
}

let signingSecret = get('API_KEY_SIGNING_SECRET')
if (!signingSecret) {
  signingSecret = newSecret()
  set('API_KEY_SIGNING_SECRET', signingSecret)
}
// A new signing secret makes the old webhook token invalid, so replace it too.
if (
  !get('FILEDROP_WEBHOOK_TOKEN') ||
  added.includes('API_KEY_SIGNING_SECRET')
) {
  set(
    'FILEDROP_WEBHOOK_TOKEN',
    signJwt({ sub: 'minio-filedrop' }, signingSecret)
  )
}
for (const name of [
  'MEDIA_ENCODING_SERVICE_TOKEN',
  'MEDIA_ENCODING_CALLBACK_SECRET',
]) {
  if (!get(name)) set(name, newSecret())
}
if (added.length > 0) {
  writeFileSync(envPath, `${lines.join('\n')}\n`, { mode: 0o600 })
  console.log(`Wrote ${added.join(', ')} to ${show(envPath)}`)
} else {
  console.log(`${show(envPath)} already has every local value`)
}

// 2. identity/supabase/signing_keys.json
if (existsSync(keysPath)) {
  console.log(`${show(keysPath)} already exists`)
} else {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const { kty, crv, x, y, d } = privateKey.export({ format: 'jwk' })
  const key = {
    kty,
    kid: randomUUID(),
    use: 'sig',
    key_ops: ['sign', 'verify'],
    alg: 'ES256',
    ext: true,
    d,
    crv,
    x,
    y,
  }
  writeFileSync(keysPath, `${JSON.stringify([key], null, 2)}\n`, {
    mode: 0o600,
  })
  console.log(`Wrote the Supabase signing key to ${show(keysPath)}`)
}
