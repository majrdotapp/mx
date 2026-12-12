import React, { createContext, useEffect, useState } from 'react'

export type EnvironmentContextType = {
  STRIPE_PUBLISHABLE_KEY: string
  STRIPE_CUSTOMER_PORTAL_URL: string
}

const defaultValues: EnvironmentContextType = {
  STRIPE_PUBLISHABLE_KEY: '',
  STRIPE_CUSTOMER_PORTAL_URL: '',
}

const EnvironmentContext = createContext<EnvironmentContextType>(defaultValues)

export const EnvironmentProvider = ({ children }) => {
  const [data, setData] = useState<EnvironmentContextType>(defaultValues)

  useEffect(() => {
    fetch(`${RWJS_API_URL}/env`)
      .then((res) => res.json())
      .then(({ data }) => setData(data))
      .catch((error) => {
        console.error('Failed to fetch environment variables:', error)
      })
  }, [])

  return (
    <EnvironmentContext.Provider value={data}>
      {children}
    </EnvironmentContext.Provider>
  )
}

export const useEnvironment = () => React.useContext(EnvironmentContext)

export default EnvironmentContext
