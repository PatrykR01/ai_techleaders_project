import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const fetchCrudList = jest.fn<(...args: unknown[]) => Promise<unknown>>()
jest.mock('@open-mercato/ui/backend/utils/crud', () => ({ fetchCrudList: (...a: unknown[]) => fetchCrudList(...a) }))

import { buyerOptionLabel, loadBuyerOptions, resolveBuyerLabel } from '../lib/buyerOptions'

const buyer = { id: 'b1', name: 'Gmina A', nip: '5260250274' }

describe('buyer options', () => {
  beforeEach(() => {
  fetchCrudList.mockReset()
})

  it('labels a buyer with a formatted NIP', () => {
    expect(buyerOptionLabel(buyer)).toBe('Gmina A (NIP 526-025-02-74)')
  })

  it('loads options with default params', async () => {
    fetchCrudList.mockResolvedValue({ items: [buyer] })
    expect(await loadBuyerOptions()).toEqual([{ value: 'b1', label: 'Gmina A (NIP 526-025-02-74)' }])
    expect(fetchCrudList).toHaveBeenCalledWith('b2g_clients/buyers', { pageSize: '50', sortField: 'name', sortDir: 'asc' })
  })

  it('adds search and active-only params', async () => {
    fetchCrudList.mockResolvedValue({ items: [] })
    await loadBuyerOptions('  gmina ', { activeOnly: true })
    expect(fetchCrudList).toHaveBeenCalledWith('b2g_clients/buyers', expect.objectContaining({ search: 'gmina', isActive: 'true' }))
  })

  it('ignores blank search and tolerates an empty response', async () => {
    fetchCrudList.mockResolvedValue(null)
    expect(await loadBuyerOptions('   ')).toEqual([])
    expect(fetchCrudList.mock.calls[0][1]).not.toHaveProperty('search')
  })

  it('resolves a buyer label or a dash when missing', async () => {
    fetchCrudList.mockResolvedValueOnce({ items: [buyer] })
    expect(await resolveBuyerLabel('b1')).toBe('Gmina A (NIP 526-025-02-74)')
    fetchCrudList.mockResolvedValueOnce({ items: [] })
    expect(await resolveBuyerLabel('x')).toBe('—')
    fetchCrudList.mockResolvedValueOnce(null)
    expect(await resolveBuyerLabel('x')).toBe('—')
  })
})
