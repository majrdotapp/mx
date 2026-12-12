import { useEffect, useState, useRef } from 'react'

import { useApolloClient } from '@apollo/client'
import { Switch } from '@headlessui/react'
import type { FindProductListQuery } from 'types/graphql'

import { useParams } from '@redwoodjs/router'

import ProductListCell from 'src/components/ProductListCell'
import type { Artist } from 'src/contexts/ArtistContext'
import { useArtist } from 'src/contexts/ArtistContext'
import { useEnvironment } from 'src/contexts/EnvironmentContext'
import type { SellingTerms } from 'src/lib/earnings'
import { dollars, salesToCoverPlan, useSellingTerms } from 'src/lib/earnings'
import { classNames } from 'src/lib/util'

interface AccountSubscriptionsProps {
  artist: Artist
}

const CREATE_CHECKOUT_SESSION = gql`
  mutation CreateCheckoutSession($input: CreateCheckoutSessionInput!) {
    checkoutSession: createCheckoutSession(input: $input) {
      id
      clientSecret
    }
  }
`

const COMPLETE_CHECKOUT_SESSION = gql`
  mutation CompleteCheckoutSession($id: String!) {
    completeCheckoutSession(id: $id)
  }
`

const Toggle = ({ enabled, onChange, className, children }) => {
  return (
    <Switch.Group
      as="div"
      className={classNames(className, 'flex items-center')}
    >
      <Switch
        checked={enabled}
        onChange={onChange}
        className={classNames(
          enabled ? 'bg-primary' : 'bg-muted',
          'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2'
        )}
      >
        <span
          aria-hidden="true"
          className={classNames(
            enabled ? 'translate-x-5' : 'translate-x-0',
            'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-background shadow ring-0 transition duration-200 ease-in-out'
          )}
        />
      </Switch>
      <span className="ml-2 flex flex-grow cursor-pointer flex-col">
        <Switch.Label as="span">{children}</Switch.Label>
      </span>
    </Switch.Group>
  )
}

const formatPrice = (product: FindProductListQuery['products'][0]) => {
  let formatted = '$' + product.defaultPrice
  if (product.recurringInterval) {
    formatted += '/' + product.recurringInterval.toLowerCase() + 'ly'
  }
  return formatted
}

// The plan in what the artist earns, not in features. The "pays for itself"
// half only makes sense for a monthly price, so a yearly plan gets the first
// sentence alone.
const earningsPitch = (
  product: FindProductListQuery['products'][0],
  terms: SellingTerms
) => {
  const perSale = `Fans pay ${dollars(
    terms.songPrice
  )} for a song and you keep ${dollars(terms.artistEarningsPerSong)}.`
  if (product.recurringInterval !== 'MONTH') return perSale

  const sales = salesToCoverPlan(
    Number(product.defaultPrice),
    terms.artistEarningsPerSong
  )
  return `${perSale} ${sales} song ${
    sales === 1 ? 'sale' : 'sales'
  } a month pay for the plan.`
}

const AccountSubscriptions = ({ artist }: AccountSubscriptionsProps) => {
  const { refreshArtist } = useArtist()
  const terms = useSellingTerms()
  const apolloClient = useApolloClient()
  const { STRIPE_PUBLISHABLE_KEY, STRIPE_CUSTOMER_PORTAL_URL } =
    useEnvironment()
  const [stripe, setStripe] = useState<stripe.Stripe>(null)
  const [selectedProductId, setSelectedProductId] = useState<
    string | undefined
  >()
  const checkoutEmbedRef = useRef<HTMLDivElement>(null)
  const { sessionId } = useParams()

  useEffect(() => {
    if (window.Stripe && STRIPE_PUBLISHABLE_KEY) {
      setStripe(window.Stripe(STRIPE_PUBLISHABLE_KEY))
    }
  }, [STRIPE_PUBLISHABLE_KEY])

  useEffect(() => {
    if (stripe && selectedProductId) {
      stripe
        .initEmbeddedCheckout({
          fetchClientSecret: async () => {
            const { data } = await apolloClient.mutate({
              mutation: CREATE_CHECKOUT_SESSION,
              variables: {
                input: {
                  artistId: artist.id,
                  productId: selectedProductId,
                },
              },
            })

            return data.checkoutSession.clientSecret
          },
        })
        .then((checkout) => {
          checkout.mount(checkoutEmbedRef.current)
        })
    }
  }, [stripe, apolloClient, artist.id, selectedProductId])

  useEffect(() => {
    if (sessionId) {
      apolloClient
        .mutate({
          mutation: COMPLETE_CHECKOUT_SESSION,
          variables: {
            id: sessionId,
          },
        })
        .then(() => {
          refreshArtist()
        })
        .then(() => {
          // remove sessionId from query params
          window.history.replaceState(
            {},
            document.title,
            window.location.pathname
          )
        })
    }
  }, [sessionId, apolloClient, artist.id, refreshArtist])

  return (
    <>
      <ProductListCell>
        {(products) =>
          products.map((product) => (
            <div key={product.id}>
              <div className="">
                <h1 className="text-4xl font-bold">{product.name}</h1>
                {terms ? (
                  <p className="mt-2 text-lg">
                    {earningsPitch(product, terms)}
                  </p>
                ) : null}
                <ul className="my-2 list-inside list-disc text-lg">
                  {product.marketingFeatures.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                <Toggle
                  className="my-2 ml-5"
                  enabled={artist.commerceEnabled}
                  onChange={() => {
                    if (!artist.commerceEnabled) {
                      setSelectedProductId(product.id)
                    }
                  }}
                >
                  {artist.commerceEnabled ? (
                    <a
                      href={`${STRIPE_CUSTOMER_PORTAL_URL}?prefilled_email=${artist.contact?.email}`}
                      className="font-bold text-foreground underline"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Manage Subscription on Stripe
                    </a>
                  ) : (
                    <span className="text-lg text-muted-foreground">
                      {formatPrice(product)}
                    </span>
                  )}
                </Toggle>
              </div>
              <div className="ml-4 max-w-[400px]" ref={checkoutEmbedRef}></div>
            </div>
          ))
        }
      </ProductListCell>
    </>
  )
}

export default AccountSubscriptions
