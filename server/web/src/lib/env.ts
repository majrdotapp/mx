type Environment = 'Local' | 'Production'

export const domain = location.hostname.split('.').slice(-2).join('.')

export const ENV: Environment = (() => {
  switch (domain) {
    case 'localhost':
      return 'Local'
    case 'getmx.app':
      return 'Production'
  }
})()

// The dashboard lives on getmx.app, but the media host stays on majr.app.
export const MEDIA_BASE_URL = (() => {
  switch (ENV) {
    case 'Local':
      return 'http://localhost:9000/public'
    default:
      return 'https://media.majr.app'
  }
})()
