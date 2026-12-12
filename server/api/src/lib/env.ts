export type Environment = 'LOCAL' | 'DEV' | 'STAGING' | 'DEMO' | 'PROD'

export const currentEnvironment: Environment = (
  process.env.ENV_NAME || 'LOCAL'
).toUpperCase() as Environment

export const appUrl =
  process.env.APP_DOMAIN === 'localhost'
    ? `http://localhost:3000`
    : `https://artists.${process.env.APP_DOMAIN}`
