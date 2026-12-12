import { AxiosInstance, AxiosRequestConfig } from 'axios'
import axios from 'axios'
import * as rax from 'retry-axios'

import { logger } from 'src/lib/logger'

const raxConfig: rax.RetryConfig = {
  // Retry 3 times on requests that return a response (500, etc) before giving up.  Defaults to 3.
  retry: 3,

  // Retry twice on errors that don't return a response (ENOTFOUND, ETIMEDOUT, etc).
  // 'noResponseRetries' is limited by the 'retry' value.
  noResponseRetries: 3,

  // Milliseconds to delay at first.  Defaults to 100. Only considered when backoffType is 'static'
  retryDelay: 100,

  // HTTP methods to automatically retry.  Defaults to:
  // ['GET', 'HEAD', 'OPTIONS', 'DELETE', 'PUT']
  httpMethodsToRetry: ['GET', 'HEAD', 'OPTIONS', 'DELETE', 'PUT'],

  // The response status codes to retry.  Supports a double
  // array with a list of ranges.  Defaults to:
  // [[100, 199], [429, 429], [500, 599]]
  statusCodesToRetry: [
    [100, 199],
    [429, 429],
    [500, 599],
  ],

  // If you are using a non static instance of Axios you need
  // to pass that instance here (const ax = axios.create())
  // instance: ax,

  // You can set the backoff type.
  // options are 'exponential' (default), 'static' or 'linear'
  backoffType: 'exponential',

  // You can detect when a retry is happening, and figure out how many
  // retry attempts have been made
  onRetryAttempt: (err) => {
    const cfg = rax.getConfig(err)
    const formatted = formatError(err)

    logger.warn(
      {
        module: 'axios',
        currentRetryAttempt: cfg.currentRetryAttempt,
        ...formatted,
      },
      'request failed'
    )
  },
}

/**
 * Every request gets a deadline. Axios ships `timeout: 0` — unbounded — so a peer that accepts
 * the connection and then never answers held a socket for its whole lifetime. On the worker that
 * is a job slot; on the API it is a request.
 *
 * 10s, not 30s, because this multiplies. `createAxiosInstanceWithRetry` attaches `retry: 3` with
 * exponential backoff, so one logical GET/PUT can cost four attempts: 10s -> ~40s worst case,
 * safely inside the 120s `JOB_TIMEOUT_MS` in src/jobs/thirdParty.ts. A 30s default would reach
 * ~120s and blow that budget instead of fitting inside it.
 *
 * NOTE what this does and does not reach. Assigning here mutates the ROOT axios defaults, which
 * the root instance re-reads per request — so `axios.post(...)` callers are covered. Instances
 * built by `axios.create()` are NOT: create() merges the defaults once, at construction, and the
 * child never looks again. That is fine for `createAxiosInstanceWithRetry` below, because a
 * caller must import this module before it can call it. It is NOT fine for a client that builds
 * its own axios without importing this module — see src/lib/knock.ts, which sets its own bound
 * for exactly that reason.
 */
axios.defaults.timeout = 10_000

axios.defaults.raxConfig = raxConfig
rax.attach()

export { axios }

export const createAxiosInstanceWithRetry = (
  config: AxiosRequestConfig
): AxiosInstance => {
  const ax = axios.create({
    raxConfig,
    ...config,
  })
  ax.defaults.raxConfig.instance = ax
  rax.attach(ax)
  return ax
}

export const formatError = (error) => {
  try {
    const { request, response } = error
    if (response) {
      return {
        method: response?.config?.method,
        url: `${response?.config?.baseURL}/${response?.config?.url}`,
        data: response?.data,
        status: response?.status,
        statusText: response?.statusText,
      }
    } else if (request) {
      //request sent but no response received
      return {
        method: request?._options?.method,
        url: request?._currentUrl,
        message: 'no response received',
        status: 503,
      }
    } else {
      return error
    }
  } catch (error) {
    return error
  }
}
