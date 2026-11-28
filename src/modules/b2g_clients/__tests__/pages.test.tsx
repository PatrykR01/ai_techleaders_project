import { describe, expect, it, jest } from '@jest/globals'
import type { ReactElement } from 'react'

jest.mock('@open-mercato/ui/backend/Page', () => ({ Page: 'Page', PageBody: 'PageBody' }))
jest.mock('../components/BuyersTable', () => ({ __esModule: true, default: 'BuyersTable' }))
jest.mock('../components/RecipientsTable', () => ({ __esModule: true, default: 'RecipientsTable' }))
jest.mock('../components/BuyerForm', () => ({ BuyerCreateForm: 'BuyerCreateForm', BuyerEditForm: 'BuyerEditForm' }))
jest.mock('../components/RecipientForm', () => ({ RecipientCreateForm: 'RecipientCreateForm', RecipientEditForm: 'RecipientEditForm' }))

import BuyersPage from '../backend/b2g/buyers/page'
import CreateBuyerPage from '../backend/b2g/buyers/create/page'
import EditBuyerPage from '../backend/b2g/buyers/[id]/edit/page'
import RecipientsPage from '../backend/b2g/recipients/page'
import CreateRecipientPage from '../backend/b2g/recipients/create/page'
import EditRecipientPage from '../backend/b2g/recipients/[id]/edit/page'
import { metadata as buyersMeta } from '../backend/b2g/buyers/page.meta'
import { metadata as buyersCreateMeta } from '../backend/b2g/buyers/create/page.meta'
import { metadata as buyersEditMeta } from '../backend/b2g/buyers/[id]/edit/page.meta'
import { metadata as recipientsMeta } from '../backend/b2g/recipients/page.meta'
import { metadata as recipientsCreateMeta } from '../backend/b2g/recipients/create/page.meta'
import { metadata as recipientsEditMeta } from '../backend/b2g/recipients/[id]/edit/page.meta'

type El = ReactElement<{ children?: El; id?: string }>
const innerOf = (el: El): El => (el.props.children as El).props.children as El

describe('b2g backend pages', () => {
  it('list pages render the table inside the page shell', () => {
    expect(innerOf(BuyersPage() as El).type).toBe('BuyersTable')
    expect(innerOf(RecipientsPage() as El).type).toBe('RecipientsTable')
  })

  it('create pages render the create form', () => {
    expect(innerOf(CreateBuyerPage() as El).type).toBe('BuyerCreateForm')
    expect(innerOf(CreateRecipientPage() as El).type).toBe('RecipientCreateForm')
  })

  it('edit pages pass the id, and render nothing without one', () => {
    const buyer = innerOf(EditBuyerPage({ params: { id: 'x' } }) as El)
    expect(buyer.type).toBe('BuyerEditForm')
    expect(buyer.props.id).toBe('x')
    expect(innerOf(EditRecipientPage({ params: { id: 'y' } }) as El).props.id).toBe('y')
    expect(EditBuyerPage({})).toBeNull()
    expect(EditBuyerPage({ params: {} })).toBeNull()
    expect(EditRecipientPage({})).toBeNull()
    expect(EditRecipientPage({ params: {} })).toBeNull()
  })

  it('every page requires auth and a features gate', () => {
    for (const meta of [buyersMeta, buyersCreateMeta, buyersEditMeta, recipientsMeta, recipientsCreateMeta, recipientsEditMeta]) {
      expect(meta.requireAuth).toBe(true)
      expect((meta.requireFeatures as string[]).every((f) => f.startsWith('b2g_clients.'))).toBe(true)
    }
  })
})
