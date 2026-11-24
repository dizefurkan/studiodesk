import { CourseForm } from '@/components/courses/CourseForm'
import { getLabels } from '@/lib/actions/labels.actions'

export default async function NewCoursePage() {
  const labels = ((await getLabels()).data ?? []).map((l) => ({ id: l.id, name: l.name }))

  return (
    <div className="space-y-6">
      <CourseForm labels={labels} />
    </div>
  )
}
