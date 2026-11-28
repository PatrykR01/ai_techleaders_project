"use client"
import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, RecordNotFoundState } from '@open-mercato/ui/backend/detail'
import { createCrud, deleteCrud, fetchCrudList, updateCrud } from '@open-mercato/ui/backend/utils/crud'
import { withFlash } from '@open-mercato/ui/backend/utils/flash'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { loadBuyerOptions, resolveBuyerLabel } from '../lib/buyerOptions'
import { recipientKindOptions } from '../lib/recipientKinds'
import type { RecipientKind } from '../data/validators'
import type { RecipientListItem } from '../types'

const API_PATH = 'b2g_clients/recipients'
const ENTITY_ID = 'b2g_clients:recipient'
const LIST_HREF = '/backend/b2g/recipients'

type Translate = ReturnType<typeof useT>

export type RecipientFormValues = {
  id?: string
  buyer_id: string
  name: string
  kind: RecipientKind
  regon: string
  street: string
  postal_code: string
  city: string
  email: string
  phone: string
  notes: string
  is_active: boolean
  updatedAt?: string | null
}

export function toRecipientFormValues(item: RecipientListItem): RecipientFormValues {
  return {
    id: item.id,
    buyer_id: item.buyer_id,
    name: item.name,
    kind: item.kind,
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

function useRecipientFields(t: Translate): CrudField[] {
  return React.useMemo<CrudField[]>(() => [
    {
      id: 'buyer_id',
      label: t('b2g_clients.recipients.form.buyer'),
      type: 'combobox',
      required: true,
      allowCustomValues: false,
      description: t('b2g_clients.recipients.form.buyerHelp'),
      loadOptions: (query?: string) => loadBuyerOptions(query, { activeOnly: true }),
      resolveLabel: (value: string) => resolveBuyerLabel(value),
    },
    { id: 'name', label: t('b2g_clients.recipients.form.name'), type: 'text', required: true, maxLength: 300, placeholder: t('b2g_clients.recipients.form.namePlaceholder') },
    { id: 'kind', label: t('b2g_clients.recipients.table.column.kind'), type: 'select', required: true, options: recipientKindOptions(t), layout: 'half' },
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

function useRecipientGroups(t: Translate): CrudFormGroup[] {
  return React.useMemo<CrudFormGroup[]>(() => [
    { id: 'identity', title: t('b2g_clients.recipients.form.groups.identity'), column: 1, fields: ['buyer_id', 'name', 'kind', 'regon'] },
    { id: 'address', title: t('b2g_clients.common.groups.address'), column: 1, fields: ['street', 'postal_code', 'city'] },
    { id: 'contact', title: t('b2g_clients.common.groups.contact'), column: 2, fields: ['email', 'phone', 'is_active'] },
    { id: 'notes', title: t('b2g_clients.common.notes'), column: 2, fields: ['notes'] },
  ], [t])
}

export function RecipientCreateForm() {
  const t = useT()
  const searchParams = useSearchParams()
  const presetBuyerId = searchParams?.get('buyerId') ?? ''
  const fields = useRecipientFields(t)
  const groups = useRecipientGroups(t)
  const initialValues = React.useMemo<Partial<RecipientFormValues>>(
    () => ({ is_active: true, kind: 'office', ...(presetBuyerId ? { buyer_id: presetBuyerId } : {}) }),
    [presetBuyerId],
  )
  return (
    <CrudForm<RecipientFormValues>
      title={t('b2g_clients.recipients.form.createTitle')}
      titleHeadingLevel={1}
      backHref={LIST_HREF}
      cancelHref={LIST_HREF}
      entityId={ENTITY_ID}
      fields={fields}
      groups={groups}
      initialValues={initialValues}
      submitLabel={t('b2g_clients.common.create')}
      successRedirect={withFlash(LIST_HREF, t('b2g_clients.recipients.flash.created'), 'success')}
      onSubmit={async (values) => { await createCrud(API_PATH, values) }}
    />
  )
}

export function RecipientEditForm({ id }: { id: string }) {
  const t = useT()
  const fields = useRecipientFields(t)
  const groups = useRecipientGroups(t)
  const [initial, setInitial] = React.useState<RecipientFormValues | null>(null)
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
        const data = await fetchCrudList<RecipientListItem>(API_PATH, { ids: id, pageSize: 1 })
        const item = data?.items?.[0]
        if (cancelled) return
        if (!item) setNotFound(true)
        else setInitial(toRecipientFormValues(item))
      } catch (error: unknown) {
        if (cancelled) return
        if ((error as { status?: number }).status === 404) setNotFound(true)
        else setLoadError(error instanceof Error && error.message ? error.message : t('b2g_clients.recipients.error.load'))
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
        label={t('b2g_clients.errors.recipient_not_found')}
        backHref={LIST_HREF}
        backLabel={t('b2g_clients.recipients.actions.backToList')}
      />
    )
  }
  if (loadError) return <ErrorMessage label={loadError} />

  return (
    <CrudForm<RecipientFormValues>
      title={t('b2g_clients.recipients.form.editTitle')}
      titleHeadingLevel={1}
      backHref={LIST_HREF}
      cancelHref={LIST_HREF}
      entityId={ENTITY_ID}
      fields={fields}
      groups={groups}
      initialValues={initial ?? { id, buyer_id: '', name: '', kind: 'office', regon: '', street: '', postal_code: '', city: '', email: '', phone: '', notes: '', is_active: true, updatedAt: null }}
      isLoading={loading}
      loadingMessage={t('b2g_clients.common.loading')}
      submitLabel={t('b2g_clients.common.save')}
      successRedirect={withFlash(LIST_HREF, t('b2g_clients.recipients.flash.saved'), 'success')}
      deleteRedirect={withFlash(LIST_HREF, t('b2g_clients.recipients.flash.deleted'), 'success')}
      onSubmit={async (values) => { await updateCrud(API_PATH, { ...values, id }) }}
      onDelete={async () => { await deleteCrud(API_PATH, id) }}
    />
  )
}
