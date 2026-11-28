import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { RecipientEditForm } from '../../../../../components/RecipientForm'

export default function EditB2gRecipientPage({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return (
    <Page>
      <PageBody>
        <RecipientEditForm id={id} />
      </PageBody>
    </Page>
  )
}
