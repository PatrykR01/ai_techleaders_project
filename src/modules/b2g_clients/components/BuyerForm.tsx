"use client"
import * as React from 'react'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, RecordNotFoundState } from '@open-mercato/ui/backend/detail'
import { createCrud, deleteCrud, fetchCrudList, updateCrud } from '@open-mercato/ui/backend/utils/crud'
import { withFlash } from '@open-mercato/ui/backend/utils/flash'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import type { BuyerListItem } from '../types'

const API_PATH = 'b2g_clients/buyers'
const ENTITY_ID = 'b2g_clients:buyer'
const LIST_HREF = '/backend/b2g/buyers'

type Translate = ReturnType<typeof useT>

export type BuyerFormValues = {
  id?: string
  name: string
  nip: string
  regon: string
  street: string
  postal_code: string
  city: string
  email: string
  phone: string
  notes: string
  is_active: boolean
  /** Carries the optimistic-lock version; `CrudForm` derives the 409 header from it. */
  updatedAt?: string | null
}

/** Maps an API item into form values. `updatedAt` MUST survive — it powers the 409 guard. */
export function toBuyerFormValues(item: BuyerListItem): BuyerFormValues {
  return {
    id: item.id,
    name: item.name,
    nip: item.nip,
    regon: item.regon ?? '',
    street: item.street ?? '',
    postal_code: item.postal_code ?? '',
    city: item.city ?? '',
    email: item.email ?? '',
    phone: item.phone ?? '',
    notes: item.notes ?? '',
    is_active: item.is_active,
    updatedAt: item.updatedAt,
  }
}

function useBuyerFields(t: Translate): CrudField[] {
  return React.useMemo<CrudField[]>(() => [
    { id: 'name', label: t('b2g_clients.buyers.form.name'), type: 'text', required: true, maxLength: 300, placeholder: t('b2g_clients.buyers.form.namePlaceholder') },
    { id: 'nip', label: t('b2g_clients.common.nip'), type: 'text', required: true, placeholder: '000-000-00-00', description: t('b2g_clients.buyers.form.nipHelp'), layout: 'half' },
    { id: 'regon', label: t('b2g_clients.common.regon'), type: 'text', layout: 'half' },
    { id: 'street', label: t('b2g_clients.common.street'), type: 'text', maxLength: 300 },
    { id: 'postal_code', label: t('b2g_clients.common.postalCode'), type: 'text', placeholder: '00-000', layout: 'half' },
    { id: 'city', label: t('b2g_clients.common.city'), type: 'text', layout: 'half' },
    { id: 'email', label: t('b2g_clients.common.email'), type: 'text', layout: 'half' },
    { id: 'phone', label: t('b2g_clients.common.phone'), type: 'text', layout: 'half' },
    { id: 'notes', label: t('b2g_clients.common.notes'), type: 'textarea', maxLength: 5000 },
    { id: 'is_active', label: t('b2g_clients.common.active'), type: 'checkbox' },
  ], [t])
}

function useBuyerGroups(t: Translate): CrudFormGroup[] {
  return React.useMemo<CrudFormGroup[]>(() => [
    { id: 'identity', title: t('b2g_clients.buyers.form.groups.identity'), column: 1, fields: ['name', 'nip', 'regon'] },
    { id: 'address', title: t('b2g_clients.common.groups.address'), column: 1, fields: ['street', 'postal_code', 'city'] },
    { id: 'contact', title: t('b2g_clients.common.groups.contact'), column: 2, fields: ['email', 'phone', 'is_active'] },
    { id: 'notes', title: t('b2g_clients.common.notes'), column: 2, fields: ['notes'] },
  ], [t])
}

export function BuyerCreateForm() {
  const t = useT()
  const fields = useBuyerFields(t)
  const groups = useBuyerGroups(t)
  const initialValues = React.useMemo<Partial<BuyerFormValues>>(() => ({ is_active: true }), [])
  return (
    <CrudForm<BuyerFormValues>
      title={t('b2g_clients.buyers.form.createTitle')}
      titleHeadingLevel={1}
      backHref={LIST_HREF}
      cancelHref={LIST_HREF}
      entityId={ENTITY_ID}
      fields={fields}
      groups={groups}
      initialValues={initialValues}
      submitLabel={t('b2g_clients.common.create')}
      successRedirect={withFlash(LIST_HREF, t('b2g_clients.buyers.flash.created'), 'success')}
      onSubmit={async (values) => { await createCrud(API_PATH, values) }}
    />
  )
}

export function BuyerEditForm({ id }: { id: string }) {
  const t = useT()
  const fields = useBuyerFields(t)
  const groups = useBuyerGroups(t)
  const [initial, setInitial] = React.useState<BuyerFormValues | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [notFound, setNotFound] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setLoadError(null)
      setNotFound(false)
      try {
        const data = await fetchCrudList<BuyerListItem>(API_PATH, { ids: id, pageSize: 1 })
        const item = data?.items?.[0]
        if (cancelled) return
        if (!item) setNotFound(true)
        else setInitial(toBuyerFormValues(item))
      } catch (error: unknown) {
        if (cancelled) return
        if ((error as { status?: number }).status === 404) setNotFound(true)
        else setLoadError(error instanceof Error && error.message ? error.message : t('b2g_clients.buyers.error.load'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [id, t])

  if (notFound) {
    return (
      <RecordNotFoundState
        label={t('b2g_clients.errors.buyer_not_found')}
        backHref={LIST_HREF}
        backLabel={t('b2g_clients.buyers.actions.backToList')}
      />
    )
  }
  if (loadError) return <ErrorMessage label={loadError} />

  return (
    <CrudForm<BuyerFormValues>
      title={t('b2g_clients.buyers.form.editTitle')}
      titleHeadingLevel={1}
      backHref={LIST_HREF}
      cancelHref={LIST_HREF}
      entityId={ENTITY_ID}
      fields={fields}
      groups={groups}
      initialValues={initial ?? { id, name: '', nip: '', regon: '', street: '', postal_code: '', city: '', email: '', phone: '', notes: '', is_active: true, updatedAt: null }}
      isLoading={loading}
      loadingMessage={t('b2g_clients.common.loading')}
      submitLabel={t('b2g_clients.common.save')}
      successRedirect={withFlash(LIST_HREF, t('b2g_clients.buyers.flash.saved'), 'success')}
      deleteRedirect={withFlash(LIST_HREF, t('b2g_clients.buyers.flash.deleted'), 'success')}
      onSubmit={async (values) => { await updateCrud(API_PATH, { ...values, id }) }}
      onDelete={async () => { await deleteCrud(API_PATH, id) }}
    />
  )
}
