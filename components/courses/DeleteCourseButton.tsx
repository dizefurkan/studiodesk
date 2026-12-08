'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal'
import { deleteCourse } from '@/lib/actions/courses.actions'

/** Delete from the course page; the course goes to "Deleted courses" and can be restored there. */
export function DeleteCourseButton({ courseId, courseName }: { courseId: string; courseName: string }) {
  const t = useTranslations('courses')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const confirmDelete = async (reason?: string) => {
    setDeleting(true)
    const res = await deleteCourse(courseId, reason)
    setDeleting(false)
    if (res.error) throw new Error(res.error)
    setOpen(false)
    toast.success(t('deleted'))
    router.push('/dashboard/courses')
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} className="text-danger hover:text-danger">
        <Trash2 /> {t('delete')}
      </Button>
      <DeleteConfirmModal
        isOpen={open}
        title={t('deleteTitle')}
        description={t('deleteDescription')}
        itemName={courseName}
        onClose={() => setOpen(false)}
        onConfirm={confirmDelete}
        withReason
        isLoading={deleting}
      />
    </>
  )
}
