"use server";

import { toDateString } from "@/lib/i18n/dates"
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/auth/getCurrentUser";
import { getOrganization } from "@/lib/auth/getOrganization";
import { logOperation } from "@/lib/actions/history.actions";
import type { Database } from "@/lib/types/database.types";
import type { PostgrestError } from '@supabase/supabase-js'
import { actionError } from '@/lib/i18n/actionError'
import { recalculateSessionEarnings } from "@/lib/earnings/sessionEarnings";

type Attendance = Database["public"]["Tables"]["attendances"]["Row"];
type CourseSession = Database["public"]["Tables"]["course_sessions"]["Row"];
type StudentPackage = Database["public"]["Tables"]["student_packages"]["Row"];


export async function removeAttendance(
  attendanceId: string,
  studentPackageId: string | null
): Promise<{ success?: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: await actionError('notAuthenticated') };

  const organization = await getOrganization();

  try {
    const supabase = await createServerSupabaseClient();

    // Fetch before state for logging
    const { data: beforeAttendance } = (await supabase
      .from("attendances")
      .select("id, session_id, student_id, student_package_id, studio_id, deduct_credits, card_collection_id")
      .eq("id", attendanceId)
      .maybeSingle()
      .overrideTypes<Attendance>());

    // A visit the card company already paid for stays: undo the collection first
    if (beforeAttendance?.card_collection_id) return { error: await actionError('cardVisitCollected') };

    // Get the current credit count (a card visit has no package)
    const { data: pkg } = studentPackageId
      ? (await supabase
          .from("student_packages")
          .select("remaining_credits")
          .eq("id", studentPackageId)
          .maybeSingle()
          .overrideTypes<StudentPackage>())
      : { data: null };

    // Restore the credit only if this record took one
    if (pkg && studentPackageId && beforeAttendance?.deduct_credits !== false) {
      const updateData = { remaining_credits: pkg.remaining_credits + 1 };
      await supabase
        .from("student_packages")
        .update(updateData)
        .eq("id", studentPackageId);
    }

    // Remove attendance record
    const { error } = await supabase
      .from("attendances")
      .delete()
      .eq("id", attendanceId);

    if (error) {
      console.error("Error removing attendance:", error);
      return { error: await actionError('removeAttendanceFailed') };
    }

    // The removed record may have counted towards the instructor's earnings
    if (beforeAttendance?.session_id) {
      const earnings = await recalculateSessionEarnings(beforeAttendance.session_id);
      if (earnings.error) console.error("[removeAttendance] Failed to recalculate earnings:", earnings.error);
    }

    // Log the attendance record deletion
    if (organization && beforeAttendance) {
      // Get student info for logging
      const { data: studentData } = (await supabase
        .from("students")
        .select("first_name, last_name")
        .eq("id", beforeAttendance.student_id)
        .maybeSingle()
        .overrideTypes<{
          first_name: string | null;
          last_name: string | null;
        }>());

      const studentName = studentData
        ? `${studentData.first_name || ""} ${studentData.last_name || ""}`.trim()
        : "Student";

      // Get course info from session
      const { data: sessionData } = (await supabase
        .from("course_sessions")
        .select("course_id")
        .eq("id", beforeAttendance.session_id)
        .maybeSingle()
        .overrideTypes<CourseSession>());

      // Log to attendance entity
      void logOperation(
        "DELETE",
        "attendance",
        attendanceId,
        {
          before: {
            sessionId: beforeAttendance.session_id,
            studentId: beforeAttendance.student_id,
            studentName: studentName,
            studentPackageId: beforeAttendance.student_package_id,
            studioId: beforeAttendance.studio_id,
          },
        },
        organization.id
      );

      // Also log to course entity so it appears in course timeline
      if (sessionData?.course_id) {
        void logOperation(
          "DELETE",
          "course",
          sessionData.course_id,
          {
            before: {
              sessionId: beforeAttendance.session_id,
              studentId: beforeAttendance.student_id,
              studentName: studentName,
              attendanceRemoved: true,
            },
          },
          organization.id
        );
      }
    }

    return { success: true };
  } catch (error) {
    console.error("Unexpected error:", error);
    return { error: await actionError('unexpected') };
  }
}

export async function recordBatchAttendance(
  courseId: string,
  sessionId: string,
  attendanceData: Array<{
    studentId: string;
    studentPackageId: string;
    status: "geldi" | "gelmedi" | "none";
    notes?: string;
    deductCredits?: boolean; // New: whether to deduct credits
    /** Card students who were absent: their card was scanned anyway (only counts if the card allows it) */
    cardScanned?: boolean;
  }>,
  studioId?: string | null,
  instructorIds?: string[] | null,
  attendanceDate?: string,
  sessionNote?: string | null
): Promise<{
  success?: boolean;
  data?: {
    sessionId: string;
    recordedCount: number;
    absenceNotesCount: number;
    skippedCount: number;
  };
  error?: string;
}> {
  /**
   * Records attendance for multiple students in a batch.
   *
   * @param courseId - ID of the course
   * @param sessionId - Temporary session ID (will be replaced with database session ID)
   * @param attendanceData - Array of attendance records (status: 'geldi', 'gelmedi', or 'none')
   * @param studioId - Optional studio where attendance was recorded
   * @param instructorIds - Optional override instructor IDs for session
   * @param attendanceDate - Date for attendance in ISO format (YYYY-MM-DD)
   *                         If not provided, uses current date.
   *                         IMPORTANT: Dates are treated as local dates in the organization's timezone.
   *                         Ensure client and server use the same timezone convention.
   *
   * Process:
   * 1. Validates date format (YYYY-MM-DD)
   * 2. Checks for existing course_sessions matching (course_id, session_date)
   * 3. Creates session on-demand if it doesn't exist (using admin client)
   * 4. Batch inserts all attendance records (both 'geldi' and 'gelmedi')
   * 5. Deducts credits for records where deductCredits=true
   * 6. Creates instructor earnings for the session
   *
   * Returns:
   * - { success: true, data: { recordedCount, absenceNotesCount, skippedCount } }
   * - { error: string } if operation fails
   *
   * Thread Safety: Race condition possible between check and create of session.
   *                Database UNIQUE constraint now prevents creation of duplicates.
   */

  const user = await getCurrentUser();
  if (!user) return { error: await actionError('notAuthenticated') };

  // ✅ VALIDATION: Ensure attendanceData is not empty
  if (!attendanceData || attendanceData.length === 0) {
    console.error(
      "[recordBatchAttendance] ERROR: attendanceData is empty - rejecting"
    );
    return { error: await actionError('attendanceEmpty') };
  }

  try {
    const supabase = await createServerSupabaseClient();

    // Validate attendance date format if provided
    if (attendanceDate) {
      // Check ISO date format (YYYY-MM-DD)
      const dateFormatRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateFormatRegex.test(attendanceDate)) {
        console.error(
          "[recordBatchAttendance] Invalid date format:",
          attendanceDate
        );
        return { error: await actionError('invalidDateFormat') };
      }

      // Validate it's a valid date
      const dateObj = new Date(attendanceDate + "T00:00:00Z");
      if (isNaN(dateObj.getTime())) {
        console.error(
          "[recordBatchAttendance] Invalid date value:",
          attendanceDate
        );
        return { error: await actionError('invalidDate') };
      }

      // Warn if date is far in the past or future (optional safeguard)
      const now = new Date();
      const attendanceDay = new Date(attendanceDate + "T00:00:00Z");
      const daysAgo = Math.floor(
        (now.getTime() - attendanceDay.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysAgo > 365) {
        console.warn(
          "[recordBatchAttendance] Attendance date is more than a year in the past:",
          attendanceDate
        );
      }
      if (daysAgo < -30) {
        console.warn(
          "[recordBatchAttendance] Attendance date is more than 30 days in the future:",
          attendanceDate
        );
      }
    }

    // The course must be visible to the caller (RLS) before anything is created for it
    // with the service-role client below.
    const { data: accessibleCourse } = await supabase
      .from("courses")
      .select("id, branch_id")
      .eq("id", courseId)
      .maybeSingle();
    if (!accessibleCourse) return { error: await actionError('courseNotFound') };

    // ✨ NEW: Ensure session exists (create on-demand if needed)
    // Check if a session already exists for this course on the specified date
    const checkDate = attendanceDate || toDateString();
    console.log("[recordBatchAttendance] Checking for session:", {
      courseId,
      checkDate,
    });

    const { data: existingSession } = (await supabase
      .from("course_sessions")
      .select("id")
      .eq("course_id", courseId)
      .eq("session_date", checkDate)
      .single()
      .overrideTypes<CourseSession>());

    let actualSessionId = sessionId;

    if (!existingSession) {
      console.log(
        "[recordBatchAttendance] Session not found, creating on-demand for course:",
        courseId
      );
      const today = attendanceDate || toDateString();

      // Use admin client to bypass RLS for session creation
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const adminClient = createAdminClient();

      const result = await adminClient
        .from("course_sessions")
        .insert({
          course_id: courseId,
          session_date: today,
          notes: sessionNote || null,
        })
        .select()
        .single()
        .overrideTypes<CourseSession>();

      const { data: createdSession, error: createError } = result as {
        data: CourseSession | null;
        error: PostgrestError | null;
      };

      if (createError || !createdSession) {
        console.error(
          "[recordBatchAttendance] Failed to create session:",
          createError
        );
        return { error: await actionError('createSessionFailed') };
      }

      actualSessionId = createdSession.id;
      console.log(
        "[recordBatchAttendance] Session created successfully:",
        actualSessionId
      );

      // If instructor(s) are specified, insert into session_instructors table
      if (instructorIds && instructorIds.length > 0) {
        const sessionInstructorRecords = instructorIds.map((id) => ({
          session_id: actualSessionId,
          instructor_id: id,
        }));

        const { error: siError } = (await supabase
          .from("session_instructors")
          .insert(sessionInstructorRecords)
          .select()
          .overrideTypes<
            { session_id: string; instructor_id: string }[]
          >());

        if (siError) {
          console.error(
            "[recordBatchAttendance] Failed to insert session instructors:",
            siError
          );
        } else {
          console.log("[recordBatchAttendance] Session instructors inserted:", {
            actualSessionId,
            count: instructorIds.length,
          });
        }
      }
    } else {
      // Session already exists for this course on this date
      actualSessionId = existingSession.id;
      console.log(
        "[recordBatchAttendance] Session already exists:",
        actualSessionId
      );

      // Update session note if provided
      if (sessionNote) {
        await supabase
          .from("course_sessions")
          .update({ notes: sessionNote })
          .eq("id", actualSessionId);
      }

      // One attendance sheet per course per day: refuse if this session already has records
      const { count: existingCount, error: attendanceCheckError } = await supabase
        .from("attendances")
        .select("id", { count: "exact", head: true })
        .eq("session_id", actualSessionId);

      if (!attendanceCheckError && (existingCount ?? 0) > 0) {
        return { error: await actionError('attendanceAlreadyTaken') };
      }

      // ✅ ensureSessionInstructors: Fill session_instructors for existing session
      // This handles the case where old sessions don't have session_instructors filled
      const { data: existingSessionInstructors } = await supabase
        .from("session_instructors")
        .select("instructor_id")
        .eq("session_id", actualSessionId);

      const hasSessionInstructors =
        existingSessionInstructors && existingSessionInstructors.length > 0;

      if (!hasSessionInstructors && instructorIds && instructorIds.length > 0) {
        console.log(
          "[recordBatchAttendance] Filling session_instructors for existing session:",
          actualSessionId
        );

        const sessionInstructorRecords = instructorIds.map((id) => ({
          session_id: actualSessionId,
          instructor_id: id,
        }));

        const { error: siError } = (await supabase
          .from("session_instructors")
          .insert(sessionInstructorRecords)
          .select()
          .overrideTypes<
            { session_id: string; instructor_id: string }[]
          >());

        if (siError) {
          console.error(
            "[recordBatchAttendance] Failed to fill session_instructors:",
            siError
          );
          // Don't fail - attendance can still be recorded
        } else {
          console.log("[recordBatchAttendance] Session instructors filled:", {
            actualSessionId,
            count: instructorIds.length,
          });
        }
      }
    }

    // Filter to "geldi" and "gelmedi" records to process (save all records, not just those with notes)
    const geldiBatch = attendanceData.filter((a) => a.status === "geldi");
    const gelmediWithNotesBatch = attendanceData.filter(
      (a) => a.status === "gelmedi"
    );

    if (geldiBatch.length === 0 && gelmediWithNotesBatch.length === 0) {
      return {
        success: true,
        data: {
          sessionId: actualSessionId,
          recordedCount: 0,
          absenceNotesCount: 0,
          skippedCount: attendanceData.length,
        },
      };
    }

    // Students who pay with a card are decided here from the database, never from the client:
    // their visit has no package and is billed at the card's fee.
    const allBatchRecords = [...geldiBatch, ...gelmediWithNotesBatch];
    const { data: payers } = await supabase
      .from("students")
      .select("id, payment_card_id, payment_cards(id, name, visit_fee, count_scanned_absent, settlement_mode, deleted_at)")
      .in("id", allBatchRecords.map((a) => a.studentId));
    const cardOf = new Map(
      (payers ?? [])
        .filter((p) => p.payment_cards && !p.payment_cards.deleted_at)
        .map((p) => [p.id, p.payment_cards!] as const)
    );

    // Every other record needs the package its credit comes from
    const invalidRecords = allBatchRecords.filter((a) => !cardOf.has(a.studentId) && !a.studentPackageId);
    if (invalidRecords.length > 0) {
      console.error(
        "Invalid records - missing studentPackageId:",
        invalidRecords
      );
      return { error: await actionError('missingPackageData') };
    }

    // ✅ VALIDATION: Ensure session or course has at least one instructor assigned
    const { data: sessionInstructors } = (await supabase
      .from("session_instructors")
      .select("instructor_id")
      .eq("session_id", actualSessionId)
      .overrideTypes<{ instructor_id: string }[]>());

    let hasInstructor = sessionInstructors && sessionInstructors.length > 0;

    if (!hasInstructor) {
      // If no session-specific instructor, check course instructors
      const { data: sessionInfo } = (await supabase
        .from("course_sessions")
        .select("course_id")
        .eq("id", actualSessionId)
        .maybeSingle()
        .overrideTypes<CourseSession>());

      if (sessionInfo) {
        const { data: courseInstructors } = (await supabase
          .from("course_instructors")
          .select("instructor_id")
          .eq("course_id", sessionInfo.course_id)
          .overrideTypes<{ instructor_id: string }[]>());

        hasInstructor = courseInstructors && courseInstructors.length > 0;
      }
    }

    if (!hasInstructor) {
      console.error(
        "[recordBatchAttendance] No instructor assigned to session or course"
      );
      return { error: await actionError('noInstructorAssigned') };
    }

    // Batch insert all attendance records (both geldi and gelmedi)
    // A card visit is billable when the student came, or (if the card allows it) when the card
    // was scanned anyway; it takes no package credit but is worth the card's fee that day.
    const billableCard = (a: (typeof allBatchRecords)[number]) => {
      const card = cardOf.get(a.studentId);
      return !!card && (a.status === "geldi" || (card.count_scanned_absent && !!a.cardScanned));
    };
    const attendanceRecords = allBatchRecords.map((a) => {
      const card = cardOf.get(a.studentId);
      if (card) {
        const billable = billableCard(a);
        return {
          session_id: actualSessionId,
          student_id: a.studentId,
          student_package_id: null,
          payment_card_id: card.id,
          visit_fee: card.visit_fee,
          card_scanned: billable,
          card_receivable: billable && card.settlement_mode === "periodic",
          studio_id: studioId || null,
          is_present: a.status === "geldi",
          deduct_credits: billable, // "took a credit" = billable visit, for earnings and reports
          notes: a.notes || null,
        };
      }
      // Same keys as a card row: in a bulk insert PostgREST sends NULL (not the column
      // default) for a key another row has, and card_scanned / card_receivable are NOT NULL
      return {
        session_id: actualSessionId,
        student_id: a.studentId,
        student_package_id: a.studentPackageId,
        payment_card_id: null,
        visit_fee: null,
        card_scanned: false,
        card_receivable: false,
        studio_id: studioId || null,
        is_present: a.status === "geldi", // TRUE for geldi, FALSE for gelmedi
        deduct_credits: a.deductCredits !== false, // Save deduct_credits flag to database
        notes: a.notes || null,
      };
    });

    console.log(
      "[recordBatchAttendance] Inserting attendance records:",
      attendanceRecords,
      "with studio:",
      studioId || "none",
      `(${geldiBatch.length} geldi + ${gelmediWithNotesBatch.length} gelmedi)`
    );
    const { data: insertedAttendances, error: insertError } = (await supabase
      .from("attendances")
      .insert(attendanceRecords)
      .select()
      .overrideTypes<Attendance[]>());

    if (insertError && insertError?.code !== "23505") {
      // 23505 = unique violation (already marked), which is ok
      console.error("Error batch inserting attendance:", insertError);
      return { error: await actionError('recordAttendanceFailed') };
    }

    // Batch update credits for each student package
    // Credit deduction happens for both "geldi" and "gelmedi" records if deductCredits is true
    const recordsToDeductCredits = allBatchRecords.filter(
      (a) => a.deductCredits !== false && !cardOf.has(a.studentId)
    );
    console.log(
      `[recordBatchAttendance] Deducting credits for ${recordsToDeductCredits.length} students (geldi + gelmedi)`
    );
    const creditDeductionResults = [];

    for (const record of recordsToDeductCredits) {
      const { data: pkg } = (await supabase
        .from("student_packages")
        .select("remaining_credits")
        .eq("id", record.studentPackageId)
        .maybeSingle()
        .overrideTypes<StudentPackage>());

      // No `> 0` guard: a student whose credits ran out may go negative; the debt is
      // settled by the next package (credits are summed per dance type).
      if (pkg) {
        const { error: updateError } = await supabase
          .from("student_packages")
          .update({ remaining_credits: pkg.remaining_credits - 1 })
          .eq("id", record.studentPackageId);

        if (!updateError) {
          creditDeductionResults.push({
            studentId: record.studentId,
            packageId: record.studentPackageId,
            previousCredits: pkg.remaining_credits,
            newCredits: pkg.remaining_credits - 1,
            status: "success",
          });
          console.log(
            `[recordBatchAttendance] Credits deducted: ${record.studentId} (${pkg.remaining_credits} → ${pkg.remaining_credits - 1})`
          );
        } else {
          console.error(
            `[recordBatchAttendance] Failed to deduct credits for ${record.studentId}:`,
            updateError
          );
        }
      } else {
        console.warn(
          `[recordBatchAttendance] No credits to deduct for ${record.studentId} or invalid package`
        );
      }
    }
    console.log(
      `[recordBatchAttendance] Credit deduction complete:`,
      creditDeductionResults
    );

    // Card visits settled "instantly" are income the day they happen (deleting the attendance
    // removes the entry). Written with the service role: instructors may take attendance but
    // cannot write to the cash register.
    const incomeRows = (insertedAttendances ?? [])
      .filter((a) => a.card_scanned && Number(a.visit_fee) > 0)
      .filter((a) => cardOf.get(a.student_id)?.settlement_mode === "instant")
      .map((a) => ({
        branch_id: accessibleCourse.branch_id,
        type: "income",
        category: "card_visit",
        amount: Number(a.visit_fee),
        attendance_id: a.id,
        description: cardOf.get(a.student_id)?.name,
      }));
    if (incomeRows.length > 0) {
      const { error: incomeError } = await createAdminClient().from("cash_transactions").insert(incomeRows);
      if (incomeError) console.error("[recordBatchAttendance] Failed to record card income:", incomeError);
    }

    // Get session and course info for instructor earnings
    console.log(
      `[recordBatchAttendance] Creating instructor earnings for session: ${actualSessionId}`
    );
    const { data: sessionData } = (await supabase
      .from("course_sessions")
      .select("course_id")
      .eq("id", actualSessionId)
      .maybeSingle()
      .overrideTypes<CourseSession>());

    if (sessionData) {
      // First check if session_instructors table has a specific instructor for this session
      const { data: sessionInstructors } = (await supabase
        .from("session_instructors")
        .select("instructor_id")
        .eq("session_id", actualSessionId)
        .overrideTypes<{ instructor_id: string }[]>());

      let instructorsToProcess: { instructor_id: string }[] = [];

      if (sessionInstructors && sessionInstructors.length > 0) {
        // Use specific instructor(s) from session_instructors
        instructorsToProcess = sessionInstructors;
        console.log(
          `[recordBatchAttendance] Found ${instructorsToProcess.length} specific instructor(s) for this session`
        );
      } else {
        // Fall back to course instructors if no session-specific instructor set
        const { data: courseInstructors } = (await supabase
          .from("course_instructors")
          .select("instructor_id")
          .eq("course_id", sessionData.course_id)
          .overrideTypes<{ instructor_id: string }[]>());

        instructorsToProcess = courseInstructors || [];
        console.log(
          `[recordBatchAttendance] No session-specific instructor; using ${instructorsToProcess.length} course instructor(s)`
        );

        // ✅ CRITICAL: Fill session_instructors BEFORE creating earnings
        // This ensures session_instructors is always consistent with instructor earnings
        if (instructorsToProcess.length > 0) {
          const sessionInstructorRecords = instructorsToProcess.map((ci) => ({
            session_id: actualSessionId,
            instructor_id: ci.instructor_id,
          }));

          const { error: siError } = (await supabase
            .from("session_instructors")
            .insert(sessionInstructorRecords)
            .select()
            .overrideTypes<
              { session_id: string; instructor_id: string }[]
            >());

          if (siError) {
            console.error(
              "[recordBatchAttendance] CRITICAL: Failed to fill session_instructors before earnings:",
              siError
            );
            // This is critical - don't proceed if session_instructors creation fails
            return {
              error: await actionError('saveInstructorFailed'),
            };
          }
          console.log(
            "[recordBatchAttendance] Session instructors filled before earnings:",
            { actualSessionId, count: instructorsToProcess.length }
          );
        }
      }

      // Earnings follow from the attendance that took a credit (see recalculateSessionEarnings)
      const earnings = await recalculateSessionEarnings(actualSessionId);
      if (earnings.error) {
        console.error("[recordBatchAttendance] Failed to calculate instructor earnings:", earnings.error);
      }
    }

    // All records (geldi + gelmedi with notes) have been inserted in the batch above
    // No need for separate gelmedi handling

    return {
      success: true,
      data: {
        sessionId: actualSessionId,
        recordedCount: geldiBatch.length,
        absenceNotesCount: gelmediWithNotesBatch.length,
        skippedCount: attendanceData.length - allBatchRecords.length,
      },
    };
  } catch (error) {
    console.error("Unexpected error in recordBatchAttendance:", error);
    return { error: await actionError('unexpected') };
  }
}

// Type for attendance reports
type AttendanceReport = Attendance & {
  students: { first_name: string | null; last_name: string | null } | null;
  course_sessions: { session_date: string } | null;
};

export async function getAttendanceReports(
  studentId?: string,
  dateFrom?: string,
  dateTo?: string
): Promise<{ data?: AttendanceReport[]; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: await actionError('notAuthenticated') };

  const organization = await getOrganization();
  if (!organization) return { error: await actionError('noOrganization') };

  try {
    const supabase = await createServerSupabaseClient();
    let query = supabase
      .from("attendances")
      .select(
        "id, student_id, session_id, created_at, students(first_name, last_name), course_sessions(session_date)"
      )
      .order("created_at", { ascending: false });

    if (studentId) {
      query = query.eq("student_id", studentId);
    }

    if (dateFrom) {
      query = query.gte("created_at", dateFrom);
    }

    if (dateTo) {
      query = query.lte("created_at", dateTo);
    }

    const result = await query.overrideTypes<AttendanceReport[]>();
    const { data, error } = result as {
      data: AttendanceReport[] | null;
      error: PostgrestError | null;
    };

    if (error) {
      console.error("Error fetching attendance reports:", error);
      return { error: await actionError('fetchReportsFailed') };
    }

    return { data: data || [] };
  } catch (error) {
    console.error("Unexpected error:", error);
    return { error: await actionError('unexpected') };
  }
}

/**
 * Undo a whole attendance sheet: give back the credits it took, remove its records,
 * the instructor earnings it created and the session itself, so it can be taken again.
 */
export async function undoSessionAttendance(
  sessionId: string
): Promise<{ success?: boolean; data?: { courseId: string; date: string }; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: await actionError('notAuthenticated') };
  const organization = await getOrganization();
  if (!organization) return { error: await actionError('noOrganization') };

  try {
    const admin = createAdminClient();

    // Scope: the session's course must belong to this organization
    const { data: session } = await admin
      .from("course_sessions")
      .select("id, session_date, course_id, courses!inner(id, name, branches!inner(organization_id))")
      .eq("id", sessionId)
      .eq("courses.branches.organization_id", organization.id)
      .maybeSingle();
    if (!session) return { error: await actionError('sessionNotFound') };

    const { data: records, error: recordsError } = await admin
      .from("attendances")
      .select("id, student_package_id, deduct_credits, card_collection_id")
      .eq("session_id", sessionId);
    if (recordsError) return { error: await actionError('undoAttendanceFailed') };
    if ((records ?? []).some((r) => r.card_collection_id)) return { error: await actionError('cardVisitCollected') };

    // Give the credits back (one per record that took one)
    const refunds = new Map<string, number>();
    for (const r of records ?? []) {
      // Card visits have no package; their cash entry goes away with the attendance (cascade)
      if (r.deduct_credits && r.student_package_id) {
        refunds.set(r.student_package_id, (refunds.get(r.student_package_id) ?? 0) + 1);
      }
    }
    for (const [packageId, count] of refunds) {
      const { data: pkg } = await admin
        .from("student_packages")
        .select("remaining_credits")
        .eq("id", packageId)
        .maybeSingle();
      if (!pkg) continue;
      await admin
        .from("student_packages")
        .update({ remaining_credits: pkg.remaining_credits + count })
        .eq("id", packageId);
    }

    const steps = await Promise.all([
      admin.from("attendances").delete().eq("session_id", sessionId),
      admin.from("instructor_earnings").delete().eq("session_id", sessionId),
      admin.from("session_instructors").delete().eq("session_id", sessionId),
    ]);
    if (steps.some((s) => s.error)) {
      console.error("[undoSessionAttendance]", steps.map((s) => s.error).filter(Boolean));
      return { error: await actionError('undoAttendanceFailed') };
    }
    const { error: sessionDeleteError } = await admin.from("course_sessions").delete().eq("id", sessionId);
    if (sessionDeleteError) {
      console.error("[undoSessionAttendance] session delete", sessionDeleteError);
      return { error: await actionError('undoAttendanceFailed') };
    }

    void logOperation(
      "DELETE",
      "attendance",
      sessionId,
      {
        before: {
          sessionId,
          courseName: session.courses.name,
          date: session.session_date,
          records: records?.length ?? 0,
        },
      },
      organization.id
    );

    return { success: true, data: { courseId: session.course_id, date: session.session_date } };
  } catch (error) {
    console.error("Unexpected error in undoSessionAttendance:", error);
    return { error: await actionError('unexpected') };
  }
}
