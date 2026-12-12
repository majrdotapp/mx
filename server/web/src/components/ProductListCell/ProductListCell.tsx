import React from 'react'

import type {
  FindProductListQuery,
  FindProductListQueryVariables,
} from 'types/graphql'

import type { CellSuccessProps, CellFailureProps } from '@redwoodjs/web'

export const QUERY = gql`
  query FindProductListQuery {
    products {
      id
      name
      marketingFeatures
      defaultPrice
      recurringInterval
    }
  }
`

export const Loading = () => <div>Loading...</div>

export const Empty = () => <div>Empty</div>

export const Failure = ({
  error,
}: CellFailureProps<FindProductListQueryVariables>) => (
  <div style={{ color: 'red' }}>Error: {error?.message}</div>
)

export const Success = ({
  products,
  children,
}: CellSuccessProps<FindProductListQuery, FindProductListQueryVariables> & {
  children: (data: FindProductListQuery['products']) => React.ReactNode
}) => {
  return <>{children(products)}</>
}
