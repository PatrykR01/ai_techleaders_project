import type { RecipientKind } from './data/validators'

/** Wire shape of a buyer (Nabywca) list/detail item — stable response keys. */
export type BuyerListItem = {
  id: string
  name: string
  nip: string
  regon: string | null
  street: string | null
  postal_code: string | null
  city: string | null
  country_code: string
  email: string | null
  phone: string | null
  notes: string | null
  is_active: boolean
  organization_id: string | null
  tenant_id: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** Wire shape of a recipient (Odbiorca) list/detail item — stable response keys. */
export type RecipientListItem = {
  id: string
  buyer_id: string
  buyer_name: string | null
  name: string
  kind: RecipientKind
  regon: string | null
  street: string | null
  postal_code: string | null
  city: string | null
  email: string | null
  phone: string | null
  notes: string | null
  is_active: boolean
  organization_id: string | null
  tenant_id: string | null
  createdAt: string | null
  updatedAt: string | null
}
