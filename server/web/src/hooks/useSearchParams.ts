import { useMemo, useCallback } from 'react'

import { useLocation, navigate } from '@redwoodjs/router'

export interface NavigateOptions {
  replace?: boolean
}

function setParamsWithoutReload(
  searchParams: URLSearchParams,
  options?: NavigateOptions
) {
  const newSearch = searchParams.toString()
  let newRelativePath = window.location.pathname
  if (newSearch.length > 0) {
    newRelativePath += `?${newSearch}`
  }

  navigate(newRelativePath, options)
}

const useSearchParams = (): [
  params: { [k: string]: string | undefined },
  update: (
    params: { [k: string]: string | undefined },
    options?: NavigateOptions
  ) => void,
  remove: (key: string, options?: NavigateOptions) => void
] => {
  const { search } = useLocation()

  const searchParam = useMemo(() => {
    return Object.fromEntries(new URLSearchParams(search))
  }, [search])

  const updateSearchParams = useCallback(
    (
      params: { [k: string]: string | undefined },
      options?: NavigateOptions
    ) => {
      const searchParams = new URLSearchParams(search)

      for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null) {
          searchParams.delete(key)
        } else {
          searchParams.set(key, value)
        }
      }
      setParamsWithoutReload(searchParams, options)
    },
    [search]
  )

  const removeSearchParam = useCallback(
    (key: string, options?: NavigateOptions) => {
      const searchParams = new URLSearchParams(search)
      searchParams.delete(key)

      setParamsWithoutReload(searchParams, options)
    },
    [search]
  )

  return [searchParam, updateSearchParams, removeSearchParam]
}

export default useSearchParams
