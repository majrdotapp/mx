import jwt from 'jsonwebtoken'

const generateApiKey = (user: any, secret: string) => {
  return jwt.sign(user, secret)
}

export default ({ args }) => {
  const user = { id: 1, roles: 'ADMIN' }
  const apiKey = generateApiKey(
    user,
    args.secret || process.env.API_KEY_SIGNING_SECRET
  )
  console.log('Generated API key:', apiKey)
}
