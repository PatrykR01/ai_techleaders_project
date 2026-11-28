/** @jest-environment jsdom */
import * as React from 'react'
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const h = {
  t: (key: string) => key,
  search: null as any,
  loadBuyerOptions: jest.fn<(...a: any[]) => any>(async () => [{ value: 'b', label: 'B' }]),
  resolveBuyerLabel: jest.fn<(...a: any[]) => any>(async () => 'Label'),
  form: null as any,
  fetchCrudList: jest.fn<(...a: any[]) => any>(),
  createCrud: jest.fn<(...a: any[]) => any>(async () => undefined),
  updateCrud: jest.fn<(...a: any[]) => any>(async () => undefined),
  deleteCrud: jest.fn<(...a: any[]) => any>(async () => undefined),
}

jest.mock('@open-mercato/ui/backend/CrudForm', () => ({
  CrudForm: (props: any) => {
    h.form = props
    return <div data-testid="form" />
  },
}))
jest.mock('@open-mercato/ui/backend/detail', () => ({
  ErrorMessage: ({ label }: any) => <div data-testid="error">{label}</div>,
  RecordNotFoundState: ({ label, backHref }: any) => <div data-testid="notfound">{label}|{backHref}</div>,
}))
jest.mock('@open-mercato/ui/backend/utils/crud', () => ({
  createCrud: (...a: unknown[]) => h.createCrud(...a),
  updateCrud: (...a: unknown[]) => h.updateCrud(...a),
  deleteCrud: (...a: unknown[]) => h.deleteCrud(...a),
  fetchCrudList: (...a: unknown[]) => h.fetchCrudList(...a),
}))
jest.mock('@open-mercato/ui/backend/utils/flash', () => ({ withFlash: (href: string, msg: string, kind: string) => `${href}|${msg}|${kind}` }))
jest.mock('@open-mercato/shared/lib/i18n/context', () => ({ useT: () => h.t }))

jest.mock('next/navigation', () => ({ useSearchParams: () => h.search }))
jest.mock('../lib/buyerOptions', () => ({
  loadBuyerOptions: (...a: unknown[]) => h.loadBuyerOptions(...a),
  resolveBuyerLabel: (...a: unknown[]) => h.resolveBuyerLabel(...a),
}))

import { RecipientCreateForm, RecipientEditForm, toRecipientFormValues } from '../components/RecipientForm'

const item = {
  id: 'b1', buyer_id: 'by1', name: 'Gmina', kind: 'school', regon: null, street: null, postal_code: null, city: null,
  country_code: 'PL', email: null, phone: null, notes: null, is_active: true, organization_id: null, tenant_id: null,
  createdAt: null, updatedAt: '2026-01-01T00:00:00.000Z',
} as any

beforeEach(() => {
  jest.clearAllMocks()
  h.search = null
})

describe('toRecipientFormValues', () => {
  it('turns nulls into empty strings and keeps the lock version', () => {
    expect(toRecipientFormValues(item)).toEqual({
      id: 'b1', buyer_id: 'by1', name: 'Gmina', kind: 'school', regon: '', street: '', postal_code: '', city: '', email: '', phone: '', notes: '',
      is_active: true, updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(toRecipientFormValues({ ...item, regon: 'r', street: 's', postal_code: 'p', city: 'c', email: 'e', phone: 'ph', notes: 'n' })).toMatchObject({
      regon: 'r', street: 's', postal_code: 'p', city: 'c', email: 'e', phone: 'ph', notes: 'n',
    })
  })
})

describe('RecipientCreateForm', () => {
  it('configures the form and submits through createCrud', async () => {
    render(<RecipientCreateForm />)
    expect(h.form.initialValues).toEqual({ is_active: true, kind: 'office' })
    expect(h.form.successRedirect).toBe('/backend/b2g/recipients|b2g_clients.recipients.flash.created|success')
    expect(h.form.fields.map((f: any) => f.id).sort()).toEqual(['buyer_id', 'city', 'email', 'is_active', 'kind', 'name', 'notes', 'phone', 'postal_code', 'regon', 'street'])
    expect(h.form.groups.length).toBeGreaterThan(0)
    await h.form.onSubmit({ name: 'X' })
    expect(h.createCrud).toHaveBeenCalledWith('b2g_clients/recipients', { name: 'X' })
  })

  it('presets the buyer from the query string', () => {
    h.search = { get: (key: string) => (key === 'buyerId' ? 'by9' : null) }
    render(<RecipientCreateForm />)
    expect(h.form.initialValues).toEqual({ is_active: true, kind: 'office', buyer_id: 'by9' })
    h.search = { get: () => null }
    render(<RecipientCreateForm />)
    expect(h.form.initialValues).not.toHaveProperty('buyer_id')
  })

  it('loads active buyers and resolves labels for the buyer combobox', async () => {
    render(<RecipientCreateForm />)
    const field = h.form.fields.find((f: any) => f.id === 'buyer_id')
    expect(await field.loadOptions('gm')).toEqual([{ value: 'b', label: 'B' }])
    expect(h.loadBuyerOptions).toHaveBeenCalledWith('gm', { activeOnly: true })
    expect(await field.resolveLabel('by1')).toBe('Label')
    expect(h.resolveBuyerLabel).toHaveBeenCalledWith('by1')
  })
})

describe('RecipientEditForm', () => {
  it('shows a loading form first, then the fetched values', async () => {
    h.fetchCrudList.mockResolvedValue({ items: [item] })
    render(<RecipientEditForm id="b1" />)
    expect(h.form.isLoading).toBe(true)
    expect(h.form.initialValues).toMatchObject({ id: 'b1', name: '', updatedAt: null })
    await act(async () => undefined)
    expect(h.fetchCrudList).toHaveBeenCalledWith('b2g_clients/recipients', { ids: 'b1', pageSize: 1 })
    expect(h.form.isLoading).toBe(false)
    expect(h.form.initialValues).toMatchObject({ name: 'Gmina', updatedAt: '2026-01-01T00:00:00.000Z' })
  })

  it('submits updates with the id and deletes by id', async () => {
    h.fetchCrudList.mockResolvedValue({ items: [item] })
    render(<RecipientEditForm id="b1" />)
    await act(async () => undefined)
    await h.form.onSubmit({ name: 'New' })
    expect(h.updateCrud).toHaveBeenCalledWith('b2g_clients/recipients', { name: 'New', id: 'b1' })
    await h.form.onDelete()
    expect(h.deleteCrud).toHaveBeenCalledWith('b2g_clients/recipients', 'b1')
    expect(h.form.deleteRedirect).toContain('flash.deleted')
    expect(h.form.successRedirect).toContain('flash.saved')
  })

  it('shows not-found for an empty result or a 404', async () => {
    h.fetchCrudList.mockResolvedValueOnce({ items: [] })
    const first = render(<RecipientEditForm id="x" />)
    await act(async () => undefined)
    expect(first.getByTestId('notfound').textContent).toBe('b2g_clients.errors.recipient_not_found|/backend/b2g/recipients')
    first.unmount()
    h.fetchCrudList.mockResolvedValueOnce(null)
    const second = render(<RecipientEditForm id="x" />)
    await act(async () => undefined)
    expect(second.getByTestId('notfound')).toBeTruthy()
    second.unmount()
    h.fetchCrudList.mockRejectedValueOnce({ status: 404 })
    const third = render(<RecipientEditForm id="x" />)
    await act(async () => undefined)
    expect(third.getByTestId('notfound')).toBeTruthy()
  })

  it('shows the error message, or a localized fallback', async () => {
    h.fetchCrudList.mockRejectedValueOnce(new Error('Boom'))
    const first = render(<RecipientEditForm id="x" />)
    await act(async () => undefined)
    expect(first.getByTestId('error').textContent).toBe('Boom')
    first.unmount()
    h.fetchCrudList.mockRejectedValueOnce(new Error(''))
    const second = render(<RecipientEditForm id="x" />)
    await act(async () => undefined)
    expect(second.getByTestId('error').textContent).toBe('b2g_clients.recipients.error.load')
    second.unmount()
    h.fetchCrudList.mockRejectedValueOnce('weird')
    const third = render(<RecipientEditForm id="x" />)
    await act(async () => undefined)
    expect(third.getByTestId('error').textContent).toBe('b2g_clients.recipients.error.load')
  })

  it('ignores results that arrive after unmount', async () => {
    let resolve!: (v: unknown) => void
    h.fetchCrudList.mockReturnValueOnce(new Promise((r) => { resolve = r }))
    const a = render(<RecipientEditForm id="x" />)
    a.unmount()
    await act(async () => resolve({ items: [item] }))
    let reject!: (e: unknown) => void
    h.fetchCrudList.mockReturnValueOnce(new Promise((_r, rj) => { reject = rj }))
    const b = render(<RecipientEditForm id="x" />)
    b.unmount()
    await act(async () => reject(new Error('late')))
    let resolveEmpty!: (v: unknown) => void
    h.fetchCrudList.mockReturnValueOnce(new Promise((r) => { resolveEmpty = r }))
    const c = render(<RecipientEditForm id="x" />)
    c.unmount()
    await act(async () => resolveEmpty({ items: [] }))
  })
})
