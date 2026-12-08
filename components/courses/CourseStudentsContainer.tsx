'use client'

import { useState } from 'react'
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
  const [refreshKey, setRefreshKey] = useState(0)
  const [studentCount, setStudentCount] = useState(0)
  // Bumped when someone leaves or rejoins the class, so the same-level list reloads too
  const [candidatesKey, setCandidatesKey] = useState(0)

  const handleStudentsAdded = () => {
    // Trigger a re-render of CourseStudentsSection by changing the key
    // This will cause the component to unmount and remount, reloading the student list
    setRefreshKey((prev) => prev + 1)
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
            key={`candidates-${refreshKey}-${candidatesKey}-${labelIds.join(',')}`}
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
        key={`students-${refreshKey}`} 
        courseId={courseId}
        courseName={courseName}
        danceTypeId={danceTypeId}
        branchId={branchId}
        onStudentsLoaded={setStudentCount}
        onChanged={() => setCandidatesKey((k) => k + 1)}
      />
    </div>
  )
}
