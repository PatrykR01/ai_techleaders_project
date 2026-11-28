"use client"
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import type { SortingState } from '@tanstack/react-table'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { RowActions } from '@open-mercato/ui/backend/RowActions'
import type { FilterValues } from '@open-mercato/ui/backend/FilterBar'
import { EmptyState } from '@open-mercato/ui/backend/EmptyState'
import { Button } from '@open-mercato/ui/primitives/button'
import { StatusBadge } from '@open-mercato/ui/primitives/status-badge'
import { fetchCrudList, deleteCrud } from '@open-mercato/ui/backend/utils/crud'
import { withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { formatNip } from '../lib/identifiers'
import type { BuyerListItem } from '../types'

const API_PATH = 'b2g_clients/buyers'
const LIST_HREF = '/backend/b2g/buyers'
const PAGE_SIZE = 50

type BuyersResponse = {
  items: BuyerListItem[]
  total: number
  totalPages: number
  totalIsCapped?: boolean
}

type Translate = ReturnType<typeof useT>

function buildColumns(t: Translate): ColumnDef<BuyerListItem>[] {
  return [
    { accessorKey: 'name', header: t('b2g_clients.buyers.table.column.name'), meta: { priority: 1, truncate: true, maxWidth: '24rem' } },
    {
      accessorKey: 'nip',
      header: t('b2g_clients.buyers.table.column.nip'),
      meta: { priority: 1 },
      cell: ({ getValue }) => <span className="font-mono text-sm">{formatNip(String(getValue() ?? ''))}</span>,
    },
    { accessorKey: 'city', header: t('b2g_clients.buyers.table.column.city'), meta: { priority: 2 } },
    { accessorKey: 'email', header: t('b2g_clients.buyers.table.column.email'), enableSorting: false, meta: { priority: 3 } },
    {
      accessorKey: 'is_active',
      header: t('b2g_clients.common.status'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ getValue }) => getValue()
        ? <StatusBadge variant="success" dot>{t('b2g_clients.common.active')}</StatusBadge>
        : <StatusBadge variant="neutral" dot>{t('b2g_clients.common.inactive')}</StatusBadge>,
    },
  ]
}

export default function BuyersTable() {
  const t = useT()
  const router = useRouter()
  const queryClient = useQueryClient()
  const scopeVersion = useOrganizationScopeVersion()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [search, setSearch] = React.useState('')
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [sorting, setSorting] = React.useState<SortingState>([{ id: 'name', desc: false }])
  const [page, setPage] = React.useState(1)

  const params = React.useMemo(() => {
    const query: Record<string, string> = {
      page: String(page),
      pageSize: String(PAGE_SIZE),
      sortField: sorting[0]?.id || 'name',
      sortDir: sorting[0]?.desc ? 'desc' : 'asc',
    }
    if (search.trim()) query.search = search.trim()
    if (filters.isActive === 'true' || filters.isActive === 'false') query.isActive = filters.isActive
    return query
  }, [filters, page, search, sorting])

  const { data, isLoading, error } = useQuery<BuyersResponse>({
    queryKey: ['b2g_clients', 'buyers', params, scopeVersion],
    queryFn: async () => fetchCrudList<BuyerListItem>(API_PATH, params),
  })

  const columns = React.useMemo(() => buildColumns(t), [t])

  const handleDelete = React.useCallback(async (row: BuyerListItem) => {
    const confirmed = await confirm({
      title: t('b2g_clients.buyers.confirm.delete', { name: row.name }),
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      await withScopedApiRequestHeaders(
        buildOptimisticLockHeader(row.updatedAt),
        () => deleteCrud(API_PATH, row.id),
      )
      flash(t('b2g_clients.buyers.flash.deleted'), 'success')
    } catch (err) {
      if (!surfaceRecordConflict(err, t)) {
        const message = err instanceof Error && err.message ? err.message : t('b2g_clients.buyers.error.delete')
        flash(message, 'error')
      }
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['b2g_clients', 'buyers'] })
    }
  }, [confirm, queryClient, t])

  const hasActiveQuery = search.trim().length > 0 || Object.keys(filters).length > 0

  return (
    <>
      <DataTable<BuyerListItem>
        title={t('b2g_clients.buyers.table.title')}
        titleHeadingLevel={1}
        actions={(
          <Button asChild>
            <Link href={`${LIST_HREF}/create`}>{t('b2g_clients.buyers.actions.create')}</Link>
          </Button>
        )}
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        error={error ? t('b2g_clients.buyers.error.load') : null}
        emptyState={(
          <EmptyState
            title={hasActiveQuery ? t('b2g_clients.common.empty.filtered') : t('b2g_clients.buyers.empty.title')}
            description={hasActiveQuery ? undefined : t('b2g_clients.buyers.empty.description')}
          />
        )}
        entityId="b2g_clients:buyer"
        extensionTableId="b2g_clients.buyers"
        searchValue={search}
        searchPlaceholder={t('b2g_clients.buyers.table.searchPlaceholder')}
        onSearchChange={(value) => {
          setSearch(value)
          setPage(1)
        }}
        searchAlign="right"
        filters={[
          {
            id: 'isActive',
            label: t('b2g_clients.common.status'),
            type: 'select',
            options: [
              { value: 'true', label: t('b2g_clients.common.active') },
              { value: 'false', label: t('b2g_clients.common.inactive') },
            ],
          },
        ]}
        filterValues={filters}
        onFiltersApply={(values: FilterValues) => {
          setFilters(values)
          setPage(1)
        }}
        onFiltersClear={() => {
          setFilters({})
          setPage(1)
        }}
        sortable
        sorting={sorting}
        onSortingChange={(next) => {
          setSorting(next)
          setPage(1)
        }}
        rowActions={(row) => (
          <RowActions
            items={[
              { id: 'edit', label: t('b2g_clients.common.edit'), href: `${LIST_HREF}/${row.id}/edit` },
              {
                id: 'recipients',
                label: t('b2g_clients.buyers.actions.viewRecipients'),
                href: `/backend/b2g/recipients?buyerId=${row.id}`,
              },
              { id: 'delete', label: t('b2g_clients.common.delete'), destructive: true, onSelect: () => handleDelete(row) },
            ]}
          />
        )}
        onRowClick={(row) => router.push(`${LIST_HREF}/${row.id}/edit`)}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          totalPages: data?.totalPages ?? 0,
          totalIsCapped: data?.totalIsCapped === true,
          onPageChange: setPage,
        }}
      />
      {ConfirmDialogElement}
    </>
  )
}
