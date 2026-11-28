import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { RecipientCreateForm } from '../../../../components/RecipientForm'

export default function CreateB2gRecipientPage() {
  return (
    <Page>
      <PageBody>
        <RecipientCreateForm />
      </PageBody>
    </Page>
  )
}
