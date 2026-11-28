import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { BuyerEditForm } from '../../../../../components/BuyerForm'

export default function EditB2gBuyerPage({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return (
    <Page>
      <PageBody>
        <BuyerEditForm id={id} />
      </PageBody>
    </Page>
  )
}
