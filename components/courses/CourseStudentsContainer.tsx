'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { CourseStudentsSection } from './CourseStudentsSection'
import { AddStudentDialog } from './AddStudentDialog'
import { CourseCandidates } from './CourseCandidates'
import { Users } from 'lucide-react'

interface CourseStudentsContainerProps {
  courseId: string
  courseName: string
  danceTypeId: string
  /** The course's branch: where package sales from this page are recorded by default */
  branchId?: string
  /** The course's labels; candidates reload when they change */
  labelIds?: string[]
}

export function CourseStudentsContainer({ courseId, courseName, danceTypeId, branchId, labelIds = [] }: CourseStudentsContainerProps) {
  const t = useTranslations()
  const queryClient = useQueryClient()
  const [studentCount, setStudentCount] = useState(0)

  // Someone joined the class: reload its students and the same-level suggestions
  const handleStudentsAdded = () => {
    void queryClient.invalidateQueries({ queryKey: ['course-students', courseId] })
    void queryClient.invalidateQueries({ queryKey: ['course-former', courseId] })
    void queryClient.invalidateQueries({ queryKey: ['course-candidates', courseId] })
    void queryClient.invalidateQueries({ queryKey: ['students-with-packages'] })
  }

  return (
    <div className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users size={20} className="text-primary" />
          <h2 className="text-2xl font-bold text-foreground">
            {t('courseStudents.title')}
            {studentCount > 0 && <span className="text-lg font-normal text-muted-foreground ml-2">({studentCount})</span>}
          </h2>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <CourseCandidates
            key={`candidates-${labelIds.join(',')}`}
            courseId={courseId}
            onAdded={handleStudentsAdded}
          />
          <AddStudentDialog
            courseId={courseId}
            danceTypeId={danceTypeId}
            enrolledStudentIds={[]}
            onStudentsAdded={handleStudentsAdded}
          />
        </div>
      </div>
      <CourseStudentsSection
        courseId={courseId}
        courseName={courseName}
        danceTypeId={danceTypeId}
        branchId={branchId}
        onStudentsLoaded={setStudentCount}
      />
    </div>
  )
}
