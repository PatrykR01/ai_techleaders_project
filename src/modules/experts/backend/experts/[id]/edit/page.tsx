import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { ExpertEditForm } from '../../../../components/ExpertForm'

export default function EditExpertPage({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return (
    <Page>
      <PageBody>
        <ExpertEditForm id={id} />
      </PageBody>
    </Page>
  )
}
