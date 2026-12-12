import Slugify from 'slugify'

export function lowerCaseKeys(obj: { [key: string]: any }): {
  [key: string]: any
} {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v])
  )
}

Slugify.extend({ _: '-', '.': '-' })

export const slugify = (str: string) =>
  Slugify(str, {
    replacement: '-', // replace spaces with replacement character, defaults to `-`
    lower: true, // convert to lower case, defaults to `false`
    strict: true, // strip special characters except replacement, defaults to `false`
    locale: 'vi', // language code of the locale to use
    trim: true, // trim leading and trailing replacement chars, defaults to `true`
  })

export function createRandomString(length) {
  let result = ''
  const characters =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const charactersLength = characters.length
  let counter = 0
  while (counter < length) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength))
    counter += 1
  }
  return result
}

// Song and Artist slugs are globally unique. A hard delete freed the slug for
// reuse; a soft delete does not, so an artist who deletes "Blue" and writes
// another "Blue" would hit a unique violation on a row they can no longer see.
// Suffixing the archived row's slug hands the name back.
export const releaseSlug = (slug: string) =>
  `${slug}-deleted-${createRandomString(6)}`
