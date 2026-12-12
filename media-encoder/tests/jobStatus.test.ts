import { describe, it, expect } from 'vitest'

import { describeJob } from '../src/jobStatus'

describe('describeJob', () => {
  it('reports SUCCEEDED for a completed job (manifest from returnvalue)', () => {
    expect(describeJob({ returnvalue: { type: 'video' } }, 'completed')).toEqual({
      status: 'SUCCEEDED',
      manifest: { type: 'video' },
    })
  })

  it('reports SUCCEEDED for a FAILED job that already persisted a manifest', () => {
    // Encode succeeded, only the callback delivery failed → not a broken upload.
    expect(
      describeJob(
        { data: { manifest: { type: 'image' } }, failedReason: 'boom' },
        'failed'
      )
    ).toEqual({ status: 'SUCCEEDED', manifest: { type: 'image' } })
  })

  it('reports FAILED with a generic error, never the raw failedReason (no stderr leak)', () => {
    // failedReason here stands in for raw ffmpeg stderr / storage paths — must not be echoed.
    expect(
      describeJob({ failedReason: 's3://uploads/secret.mov: No such file' }, 'failed')
    ).toEqual({ status: 'FAILED', error: 'encode failed' })
  })

  it('maps non-terminal states', () => {
    expect(describeJob({}, 'waiting')).toEqual({ status: 'QUEUED' })
    expect(describeJob({}, 'active')).toEqual({ status: 'PROCESSING' })
  })
})
