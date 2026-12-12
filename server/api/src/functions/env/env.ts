import { URL } from 'url'

import type { APIGatewayEvent, Context } from 'aws-lambda'

const corsWrapper = (handler) => {
  return async (event, context) => {
    const appDomain = process.env.APP_DOMAIN
    const origin = event.headers.origin || event.headers.referer

    let originHost = ''
    if (origin) {
      try {
        originHost = new URL(origin).hostname
      } catch {
        originHost = ''
      }
    }

    // Allow the apex domain or a true subdomain of it. `endsWith(appDomain)`
    // alone would also match an attacker-controlled host like "evilmajr.app",
    // and `new URL(undefined)` throws when no Origin/Referer header is present.
    const isAllowedOrigin =
      !!originHost &&
      !!appDomain &&
      (originHost === appDomain || originHost.endsWith(`.${appDomain}`))

    const headers = {
      'Access-Control-Allow-Origin': isAllowedOrigin ? origin : 'null',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
      'Access-Control-Allow-Headers': 'Content-Type,rid,st-auth-mode',
      'Access-Control-Allow-Credentials': 'true',
    }

    // Handle preflight request
    if (event.httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers,
      }
    }

    const response = await handler(event, context)
    return {
      ...response,
      headers: {
        ...headers,
        ...response.headers,
      },
    }
  }
}

import { logger } from 'src/lib/logger'

/**
 * The handler function is your code that processes http request events.
 * You can use return and throw to send a response or error, respectively.
 *
 * Important: When deployed, a custom serverless function is an open API endpoint and
 * is your responsibility to secure appropriately.
 *
 * @see {@link https://redwoodjs.com/docs/serverless-functions#security-considerations|Serverless Function Considerations}
 * in the RedwoodJS documentation for more information.
 *
 * @typedef { import('aws-lambda').APIGatewayEvent } APIGatewayEvent
 * @typedef { import('aws-lambda').Context } Context
 * @param { APIGatewayEvent } event - an object which contains information from the invoker.
 * @param { Context } context - contains information about the invocation,
 * function, and execution environment.
 */
export const handler = corsWrapper(
  async (event: APIGatewayEvent, _context: Context) => {
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        data: {
          STRIPE_PUBLISHABLE_KEY: process.env.STRIPE_PUBLISHABLE_KEY,
          STRIPE_CUSTOMER_PORTAL_URL: process.env.STRIPE_CUSTOMER_PORTAL_URL,
        },
      }),
    }
  }
)
