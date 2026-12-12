// To access your database
// Append api/* to import from api and web/* to import from web
import { syncProducts } from 'api/src/services/products/products'

export default async ({ args }) => {
  console.log(':: Syncing stripe products ::')
  await syncProducts()
}
