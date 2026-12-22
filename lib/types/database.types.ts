export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      attendances: {
        Row: {
          card_collection_id: string | null
          card_receivable: boolean
          card_scanned: boolean
          created_at: string
          deduct_credits: boolean
          id: string
          is_present: boolean
          notes: string | null
          payment_card_id: string | null
          session_id: string
          student_id: string
          student_package_id: string | null
          studio_id: string | null
          updated_at: string
          visit_fee: number | null
        }
        ComputedFields: never
        Insert: {
          card_collection_id?: string | null
          card_receivable?: boolean
          card_scanned?: boolean
          created_at?: string
          deduct_credits?: boolean
          id?: string
          is_present?: boolean
          notes?: string | null
          payment_card_id?: string | null
          session_id: string
          student_id: string
          student_package_id?: string | null
          studio_id?: string | null
          updated_at?: string
          visit_fee?: number | null
        }
        Update: {
          card_collection_id?: string | null
          card_receivable?: boolean
          card_scanned?: boolean
          created_at?: string
          deduct_credits?: boolean
          id?: string
          is_present?: boolean
          notes?: string | null
          payment_card_id?: string | null
          session_id?: string
          student_id?: string
          student_package_id?: string | null
          studio_id?: string | null
          updated_at?: string
          visit_fee?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "attendances_card_collection_id_fkey"
            columns: ["card_collection_id"]
            isOneToOne: false
            referencedRelation: "card_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendances_payment_card_id_fkey"
            columns: ["payment_card_id"]
            isOneToOne: false
            referencedRelation: "payment_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendances_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "course_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendances_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendances_student_package_id_fkey"
            columns: ["student_package_id"]
            isOneToOne: false
            referencedRelation: "student_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendances_studio_id_fkey"
            columns: ["studio_id"]
            isOneToOne: false
            referencedRelation: "studios"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_instructors: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          instructor_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          instructor_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          instructor_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_instructors_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_instructors_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          deleted_reason: string | null
          id: string
          name: string
          organization_id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          id?: string
          name: string
          organization_id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          id?: string
          name?: string
          organization_id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      card_collections: {
        Row: {
          created_at: string | null
          created_by: string | null
          expected_amount: number
          id: string
          note: string | null
          organization_id: string
          payment_card_id: string
          period_from: string
          period_to: string
          received_amount: number
          visit_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          expected_amount: number
          id?: string
          note?: string | null
          organization_id: string
          payment_card_id: string
          period_from: string
          period_to: string
          received_amount: number
          visit_count: number
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          expected_amount?: number
          id?: string
          note?: string | null
          organization_id?: string
          payment_card_id?: string
          period_from?: string
          period_to?: string
          received_amount?: number
          visit_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "card_collections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_collections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_collections_payment_card_id_fkey"
            columns: ["payment_card_id"]
            isOneToOne: false
            referencedRelation: "payment_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_transactions: {
        Row: {
          amount: number
          attendance_id: string | null
          branch_id: string
          card_collection_id: string | null
          category: string
          created_at: string
          description: string | null
          id: string
          student_package_id: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          attendance_id?: string | null
          branch_id: string
          card_collection_id?: string | null
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          student_package_id?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          amount?: number
          attendance_id?: string | null
          branch_id?: string
          card_collection_id?: string | null
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          student_package_id?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_transactions_attendance_id_fkey"
            columns: ["attendance_id"]
            isOneToOne: false
            referencedRelation: "attendances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_transactions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_transactions_card_collection_id_fkey"
            columns: ["card_collection_id"]
            isOneToOne: false
            referencedRelation: "card_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_transactions_student_package_id_fkey"
            columns: ["student_package_id"]
            isOneToOne: false
            referencedRelation: "student_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      course_instructors: {
        Row: {
          course_id: string
          created_at: string
          id: string
          instructor_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          instructor_id: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          instructor_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_instructors_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_instructors_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["id"]
          },
        ]
      }
      course_labels: {
        Row: {
          course_id: string
          created_at: string
          label_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          label_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          label_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_labels_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_labels_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "labels"
            referencedColumns: ["id"]
          },
        ]
      }
      course_sessions: {
        Row: {
          course_id: string
          created_at: string
          id: string
          notes: string | null
          session_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          notes?: string | null
          session_date: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          session_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_student_departures: {
        Row: {
          course_id: string
          id: string
          joined_at: string | null
          left_at: string
          left_by: string | null
          moved_to_course_id: string | null
          reason: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          id?: string
          joined_at?: string | null
          left_at?: string
          left_by?: string | null
          moved_to_course_id?: string | null
          reason?: string
          student_id: string
        }
        Update: {
          course_id?: string
          id?: string
          joined_at?: string | null
          left_at?: string
          left_by?: string | null
          moved_to_course_id?: string | null
          reason?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_student_departures_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_student_departures_moved_to_course_id_fkey"
            columns: ["moved_to_course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_student_departures_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      course_students: {
        Row: {
          course_id: string
          created_at: string
          id: string
          joined_at: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          joined_at?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          joined_at?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_students_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_students_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          branch_id: string
          created_at: string
          dance_type_id: string
          day_of_week: number
          deleted_at: string | null
          deleted_by: string | null
          deleted_reason: string | null
          end_time: string
          id: string
          name: string
          start_time: string
          studio_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          dance_type_id: string
          day_of_week: number
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          end_time: string
          id?: string
          name: string
          start_time: string
          studio_id?: string | null
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          dance_type_id?: string
          day_of_week?: number
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          end_time?: string
          id?: string
          name?: string
          start_time?: string
          studio_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_dance_type_id_fkey"
            columns: ["dance_type_id"]
            isOneToOne: false
            referencedRelation: "dance_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_studio_id_fkey"
            columns: ["studio_id"]
            isOneToOne: false
            referencedRelation: "studios"
            referencedColumns: ["id"]
          },
        ]
      }
      dance_types: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          deleted_reason: string | null
          description: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          description?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dance_types_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dance_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_requests: {
        Row: {
          city: string | null
          created_at: string
          email: string | null
          id: string
          locale: string
          message: string | null
          name: string
          phone: string
          status: string
          student_count: string | null
          studio_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          created_at?: string
          email?: string | null
          id?: string
          locale?: string
          message?: string | null
          name: string
          phone: string
          status?: string
          student_count?: string | null
          studio_name: string
          updated_at?: string
        }
        Update: {
          city?: string | null
          created_at?: string
          email?: string | null
          id?: string
          locale?: string
          message?: string | null
          name?: string
          phone?: string
          status?: string
          student_count?: string | null
          studio_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      history_logs: {
        Row: {
          action: string
          created_at: string
          data: Json | null
          entity: string
          entity_id: string
          id: string
          organization_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          data?: Json | null
          entity: string
          entity_id: string
          id?: string
          organization_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          data?: Json | null
          entity?: string
          entity_id?: string
          id?: string
          organization_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "history_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_adjustments: {
        Row: {
          amount: number
          applies_on: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          instructor_id: string
          kind: string
          organization_id: string
          source_session_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          applies_on: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          instructor_id: string
          kind: string
          organization_id: string
          source_session_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          applies_on?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          instructor_id?: string
          kind?: string
          organization_id?: string
          source_session_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_adjustments_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_adjustments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_adjustments_source_session_id_fkey"
            columns: ["source_session_id"]
            isOneToOne: false
            referencedRelation: "course_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_earnings: {
        Row: {
          amount: number
          breakdown: Json | null
          calculated_amount: number | null
          created_at: string
          earned_on: string
          id: string
          instructor_id: string
          is_manual: boolean
          session_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          breakdown?: Json | null
          calculated_amount?: number | null
          created_at?: string
          earned_on: string
          id?: string
          instructor_id: string
          is_manual?: boolean
          session_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          breakdown?: Json | null
          calculated_amount?: number | null
          created_at?: string
          earned_on?: string
          id?: string
          instructor_id?: string
          is_manual?: boolean
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_earnings_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_earnings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "course_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_pay_periods: {
        Row: {
          closed_at: string
          closed_by: string | null
          created_at: string
          id: string
          organization_id: string
          period_month: string
          summary: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string
          closed_by?: string | null
          created_at?: string
          id?: string
          organization_id: string
          period_month: string
          summary?: Json | null
          updated_at?: string
        }
        Update: {
          closed_at?: string
          closed_by?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          period_month?: string
          summary?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_pay_periods_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_payouts: {
        Row: {
          amount: number
          branch_id: string
          cash_transaction_id: string | null
          created_at: string
          created_by: string | null
          id: string
          instructor_id: string
          method: string
          note: string | null
          organization_id: string
          paid_on: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          cash_transaction_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instructor_id: string
          method?: string
          note?: string | null
          organization_id: string
          paid_on: string
          updated_at?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          cash_transaction_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instructor_id?: string
          method?: string
          note?: string | null
          organization_id?: string
          paid_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_payouts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_payouts_cash_transaction_id_fkey"
            columns: ["cash_transaction_id"]
            isOneToOne: true
            referencedRelation: "cash_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_payouts_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_payouts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_rate_versions: {
        Row: {
          amount: number | null
          created_at: string
          created_by: string | null
          effective_from: string
          id: string
          min_amount: number | null
          pay_model: string
          rate_id: string
          ratio: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          effective_from: string
          id?: string
          min_amount?: number | null
          pay_model: string
          rate_id: string
          ratio?: number
          updated_at?: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          min_amount?: number | null
          pay_model?: string
          rate_id?: string
          ratio?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_rate_versions_rate_id_fkey"
            columns: ["rate_id"]
            isOneToOne: false
            referencedRelation: "instructor_rates"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_rates: {
        Row: {
          amount: number | null
          branch_id: string
          created_at: string
          dance_type_id: string
          id: string
          instructor_id: string
          min_amount: number | null
          pay_model: string
          ratio_per_class: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          branch_id: string
          created_at?: string
          dance_type_id: string
          id?: string
          instructor_id: string
          min_amount?: number | null
          pay_model?: string
          ratio_per_class?: number
          updated_at?: string
        }
        Update: {
          amount?: number | null
          branch_id?: string
          created_at?: string
          dance_type_id?: string
          id?: string
          instructor_id?: string
          min_amount?: number | null
          pay_model?: string
          ratio_per_class?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_rates_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_rates_dance_type_id_fkey"
            columns: ["dance_type_id"]
            isOneToOne: false
            referencedRelation: "dance_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_rates_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["id"]
          },
        ]
      }
      instructors: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          deleted_reason: string | null
          email: string
          first_name: string
          gender: string | null
          id: string
          last_name: string
          organization_id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          email: string
          first_name: string
          gender?: string | null
          id?: string
          last_name: string
          organization_id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          email?: string
          first_name?: string
          gender?: string | null
          id?: string
          last_name?: string
          organization_id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructors_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          organization_id: string
          role: string
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id: string
          role?: string
          status?: string
          token: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id?: string
          role?: string
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      labels: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "labels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_activities: {
        Row: {
          body: string | null
          created_at: string
          created_by: string | null
          data: Json | null
          id: string
          lead_id: string
          organization_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          data?: Json | null
          id?: string
          lead_id: string
          organization_id: string
          type: string
        }
        Update: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          data?: Json | null
          id?: string
          lead_id?: string
          organization_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_activities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_group_members: {
        Row: {
          created_at: string
          group_id: string
          lead_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          lead_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          lead_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "lead_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_group_members_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_groups: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_reminders: {
        Row: {
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_at: string
          id: string
          lead_id: string
          note: string | null
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_at: string
          id?: string
          lead_id: string
          note?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_at?: string
          id?: string
          lead_id?: string
          note?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_reminders_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_reminders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          branch_id: string | null
          converted_at: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          email: string | null
          first_name: string
          id: string
          instagram: string | null
          interested_course_id: string | null
          interested_dance_type_id: string | null
          last_contact_at: string | null
          last_name: string | null
          lost_reason: string | null
          notes: string | null
          organization_id: string
          phone: string | null
          phone_key: string | null
          referred_by_student_id: string | null
          source: string
          source_detail: string | null
          status: string
          status_changed_at: string
          student_id: string | null
          trial_attended: boolean | null
          trial_course_id: string | null
          trial_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          converted_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          first_name: string
          id?: string
          instagram?: string | null
          interested_course_id?: string | null
          interested_dance_type_id?: string | null
          last_contact_at?: string | null
          last_name?: string | null
          lost_reason?: string | null
          notes?: string | null
          organization_id: string
          phone?: string | null
          phone_key?: never
          referred_by_student_id?: string | null
          source?: string
          source_detail?: string | null
          status?: string
          status_changed_at?: string
          student_id?: string | null
          trial_attended?: boolean | null
          trial_course_id?: string | null
          trial_date?: string | null
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          converted_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          first_name?: string
          id?: string
          instagram?: string | null
          interested_course_id?: string | null
          interested_dance_type_id?: string | null
          last_contact_at?: string | null
          last_name?: string | null
          lost_reason?: string | null
          notes?: string | null
          organization_id?: string
          phone?: string | null
          phone_key?: never
          referred_by_student_id?: string | null
          source?: string
          source_detail?: string | null
          status?: string
          status_changed_at?: string
          student_id?: string | null
          trial_attended?: boolean | null
          trial_course_id?: string | null
          trial_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_interested_course_id_fkey"
            columns: ["interested_course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_interested_dance_type_id_fkey"
            columns: ["interested_dance_type_id"]
            isOneToOne: false
            referencedRelation: "dance_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_referred_by_student_id_fkey"
            columns: ["referred_by_student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_trial_course_id_fkey"
            columns: ["trial_course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      message_logs: {
        Row: {
          body: string
          channel: string
          created_at: string
          error: string | null
          id: string
          lead_id: string | null
          organization_id: string
          provider: string | null
          provider_message_id: string | null
          recipient: string
          sent_by: string | null
          status: string
          student_id: string | null
          template_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel: string
          created_at?: string
          error?: string | null
          id?: string
          lead_id?: string | null
          organization_id: string
          provider?: string | null
          provider_message_id?: string | null
          recipient: string
          sent_by?: string | null
          status?: string
          student_id?: string | null
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          error?: string | null
          id?: string
          lead_id?: string | null
          organization_id?: string
          provider?: string | null
          provider_message_id?: string | null
          recipient?: string
          sent_by?: string | null
          status?: string
          student_id?: string | null
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_logs_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_logs_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "message_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          body: string
          category: string
          created_at: string
          created_by: string | null
          default_key: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          category?: string
          created_at?: string
          created_by?: string | null
          default_key?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          category?: string
          created_at?: string
          created_by?: string | null
          default_key?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          body: string
          color: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          done_at: string | null
          done_by: string | null
          due_at: string | null
          id: string
          organization_id: string
          pinned: boolean
          student_id: string | null
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          body: string
          color?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_at?: string | null
          id?: string
          organization_id: string
          pinned?: boolean
          student_id?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          body?: string
          color?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_at?: string | null
          id?: string
          organization_id?: string
          pinned?: boolean
          student_id?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_users: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_users_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          allow_makeup_sessions: boolean | null
          allow_manager_invite: boolean | null
          allow_member_delete: boolean | null
          allow_role_change: boolean | null
          attendance_per_week_limit: number | null
          business_type: string
          created_at: string
          currency: string | null
          id: string
          is_active: boolean
          name: string
          seeded_message_templates: string[]
          timezone: string | null
          updated_at: string
          virtual_sessions_weeks: number | null
          week_start_day: number | null
        }
        ComputedFields: never
        Insert: {
          allow_makeup_sessions?: boolean | null
          allow_manager_invite?: boolean | null
          allow_member_delete?: boolean | null
          allow_role_change?: boolean | null
          attendance_per_week_limit?: number | null
          business_type?: string
          created_at?: string
          currency?: string | null
          id?: string
          is_active?: boolean
          name: string
          seeded_message_templates?: string[]
          timezone?: string | null
          updated_at?: string
          virtual_sessions_weeks?: number | null
          week_start_day?: number | null
        }
        Update: {
          allow_makeup_sessions?: boolean | null
          allow_manager_invite?: boolean | null
          allow_member_delete?: boolean | null
          allow_role_change?: boolean | null
          attendance_per_week_limit?: number | null
          business_type?: string
          created_at?: string
          currency?: string | null
          id?: string
          is_active?: boolean
          name?: string
          seeded_message_templates?: string[]
          timezone?: string | null
          updated_at?: string
          virtual_sessions_weeks?: number | null
          week_start_day?: number | null
        }
        Relationships: []
      }
      packages: {
        Row: {
          created_at: string
          dance_type_id: string
          deleted_at: string | null
          deleted_by: string | null
          deleted_reason: string | null
          id: string
          name: string
          organization_id: string
          price: number
          total_credits: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dance_type_id: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          id?: string
          name: string
          organization_id: string
          price: number
          total_credits: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          dance_type_id?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          id?: string
          name?: string
          organization_id?: string
          price?: number
          total_credits?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "packages_dance_type_id_fkey"
            columns: ["dance_type_id"]
            isOneToOne: false
            referencedRelation: "dance_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packages_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_cards: {
        Row: {
          count_scanned_absent: boolean
          created_at: string | null
          deleted_at: string | null
          deleted_by: string | null
          earnings_timing: string
          id: string
          name: string
          organization_id: string
          settlement_mode: string
          updated_at: string | null
          visit_fee: number
        }
        ComputedFields: never
        Insert: {
          count_scanned_absent?: boolean
          created_at?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          earnings_timing?: string
          id?: string
          name: string
          organization_id: string
          settlement_mode?: string
          updated_at?: string | null
          visit_fee: number
        }
        Update: {
          count_scanned_absent?: boolean
          created_at?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          earnings_timing?: string
          id?: string
          name?: string
          organization_id?: string
          settlement_mode?: string
          updated_at?: string | null
          visit_fee?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_cards_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_cards_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_promises: {
        Row: {
          amount: number | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          due_date: string
          id: string
          lead_id: string | null
          note: string | null
          organization_id: string
          package_id: string | null
          paid_at: string | null
          status: string
          student_id: string | null
          student_package_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date: string
          id?: string
          lead_id?: string | null
          note?: string | null
          organization_id: string
          package_id?: string | null
          paid_at?: string | null
          status?: string
          student_id?: string | null
          student_package_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string
          id?: string
          lead_id?: string | null
          note?: string | null
          organization_id?: string
          package_id?: string | null
          paid_at?: string | null
          status?: string
          student_id?: string | null
          student_package_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_promises_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_student_package_id_fkey"
            columns: ["student_package_id"]
            isOneToOne: false
            referencedRelation: "student_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      planned_class_entries: {
        Row: {
          cash_transaction_id: string | null
          created_at: string
          created_by: string | null
          deposit_amount: number | null
          deposit_paid_at: string | null
          id: string
          lead_id: string | null
          note: string | null
          organization_id: string
          payment_card_id: string | null
          planned_class_id: string
          preferred_note: string | null
          status: string
          status_changed_at: string
          student_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cash_transaction_id?: string | null
          created_at?: string
          created_by?: string | null
          deposit_amount?: number | null
          deposit_paid_at?: string | null
          id?: string
          lead_id?: string | null
          note?: string | null
          organization_id: string
          payment_card_id?: string | null
          planned_class_id: string
          preferred_note?: string | null
          status?: string
          status_changed_at?: string
          student_id?: string | null
          updated_at?: string
        }
        Update: {
          cash_transaction_id?: string | null
          created_at?: string
          created_by?: string | null
          deposit_amount?: number | null
          deposit_paid_at?: string | null
          id?: string
          lead_id?: string | null
          note?: string | null
          organization_id?: string
          payment_card_id?: string | null
          planned_class_id?: string
          preferred_note?: string | null
          status?: string
          status_changed_at?: string
          student_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "planned_class_entries_cash_transaction_id_fkey"
            columns: ["cash_transaction_id"]
            isOneToOne: false
            referencedRelation: "cash_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_class_entries_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_class_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_class_entries_payment_card_id_fkey"
            columns: ["payment_card_id"]
            isOneToOne: false
            referencedRelation: "payment_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_class_entries_planned_class_id_fkey"
            columns: ["planned_class_id"]
            isOneToOne: false
            referencedRelation: "planned_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_class_entries_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      planned_classes: {
        Row: {
          branch_id: string | null
          capacity: number | null
          course_id: string | null
          created_at: string
          created_by: string | null
          dance_type_id: string | null
          deleted_at: string | null
          deposit_amount: number | null
          id: string
          name: string
          notes: string | null
          organization_id: string
          schedule_note: string | null
          start_date: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          capacity?: number | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          dance_type_id?: string | null
          deleted_at?: string | null
          deposit_amount?: number | null
          id?: string
          name: string
          notes?: string | null
          organization_id: string
          schedule_note?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          capacity?: number | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          dance_type_id?: string | null
          deleted_at?: string | null
          deposit_amount?: number | null
          id?: string
          name?: string
          notes?: string | null
          organization_id?: string
          schedule_note?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "planned_classes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_classes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_classes_dance_type_id_fkey"
            columns: ["dance_type_id"]
            isOneToOne: false
            referencedRelation: "dance_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_classes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      session_instructors: {
        Row: {
          created_at: string
          id: string
          instructor_id: string
          session_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          instructor_id: string
          session_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          instructor_id?: string
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_instructors_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_instructors_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "course_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      student_balance_entries: {
        Row: {
          amount: number
          cash_transaction_id: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          note: string | null
          organization_id: string
          student_id: string
          student_package_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          cash_transaction_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          note?: string | null
          organization_id: string
          student_id: string
          student_package_id?: string | null
        }
        Update: {
          amount?: number
          cash_transaction_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          organization_id?: string
          student_id?: string
          student_package_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_balance_entries_cash_transaction_id_fkey"
            columns: ["cash_transaction_id"]
            isOneToOne: false
            referencedRelation: "cash_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_balance_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_balance_entries_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_balance_entries_student_package_id_fkey"
            columns: ["student_package_id"]
            isOneToOne: false
            referencedRelation: "student_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      student_labels: {
        Row: {
          created_at: string
          label_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          label_id: string
          student_id: string
        }
        Update: {
          created_at?: string
          label_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_labels_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "labels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_labels_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_packages: {
        Row: {
          created_at: string
          expire_date: string | null
          id: string
          is_gift: boolean
          package_id: string
          price: number | null
          purchase_date: string
          remaining_credits: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expire_date?: string | null
          id?: string
          is_gift?: boolean
          package_id: string
          price?: number | null
          purchase_date?: string
          remaining_credits: number
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expire_date?: string | null
          id?: string
          is_gift?: boolean
          package_id?: string
          price?: number | null
          purchase_date?: string
          remaining_credits?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_packages_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_packages_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          birth_date: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          deleted_reason: string | null
          email: string | null
          first_name: string
          gender: string | null
          id: string
          is_active: boolean
          last_name: string
          messages_opt_out: boolean
          notes: string | null
          organization_id: string
          payment_card_id: string | null
          phone: string | null
          phone_key: string | null
          status_changed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birth_date?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          email?: string | null
          first_name: string
          gender?: string | null
          id?: string
          is_active?: boolean
          last_name: string
          messages_opt_out?: boolean
          notes?: string | null
          organization_id: string
          payment_card_id?: string | null
          phone?: string | null
          phone_key?: never
          status_changed_at?: string | null
          updated_at?: string
        }
        Update: {
          birth_date?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_reason?: string | null
          email?: string | null
          first_name?: string
          gender?: string | null
          id?: string
          is_active?: boolean
          last_name?: string
          messages_opt_out?: boolean
          notes?: string | null
          organization_id?: string
          payment_card_id?: string | null
          phone?: string | null
          phone_key?: never
          status_changed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "students_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "students_payment_card_id_fkey"
            columns: ["payment_card_id"]
            isOneToOne: false
            referencedRelation: "payment_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      studios: {
        Row: {
          branch_id: string
          capacity: number | null
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          capacity?: number | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          capacity?: number | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "studios_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_connectors: {
        Row: {
          account_name: string | null
          account_phone: string | null
          created_at: string
          created_by: string | null
          id: string
          last_seen_at: string | null
          organization_id: string
          qr: string | null
          resync_requested: boolean
          status: string
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_name?: string | null
          account_phone?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          organization_id: string
          qr?: string | null
          resync_requested?: boolean
          status?: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          account_name?: string | null
          account_phone?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          organization_id?: string
          qr?: string | null
          resync_requested?: boolean
          status?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_connectors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_contacts: {
        Row: {
          created_at: string
          id: string
          lid: string | null
          name: string | null
          organization_id: string
          phone: string | null
          student_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lid?: string | null
          name?: string | null
          organization_id: string
          phone?: string | null
          student_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          lid?: string | null
          name?: string | null
          organization_id?: string
          phone?: string | null
          student_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_contacts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_group_members: {
        Row: {
          contact_id: string
          group_id: string
          is_admin: boolean
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          group_id: string
          is_admin?: boolean
        }
        Update: {
          contact_id?: string
          group_id?: string
          is_admin?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_group_members_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_groups: {
        Row: {
          course_id: string | null
          created_at: string
          id: string
          jid: string
          organization_id: string
          participant_count: number
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          id?: string
          jid: string
          organization_id: string
          participant_count?: number
          subject?: string | null
          updated_at?: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          id?: string
          jid?: string
          organization_id?: string
          participant_count?: number
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_groups_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_poll_invitations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          poll_id: string
          status: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          poll_id: string
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          poll_id?: string
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_poll_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_poll_invitations_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_polls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_poll_invitations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_poll_votes: {
        Row: {
          contact_id: string
          manual: boolean
          organization_id: string
          poll_id: string
          selected: NonNullable<Json>
          unreadable_at: string | null
          voted_at: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          manual?: boolean
          organization_id: string
          poll_id: string
          selected?: NonNullable<Json>
          unreadable_at?: string | null
          voted_at?: string
        }
        Update: {
          contact_id?: string
          manual?: boolean
          organization_id?: string
          poll_id?: string
          selected?: NonNullable<Json>
          unreadable_at?: string | null
          voted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_poll_votes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_poll_votes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_poll_votes_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_polls: {
        Row: {
          created_at: string
          creator_contact_id: string | null
          group_id: string
          id: string
          message_id: string
          option_roles: NonNullable<Json>
          options: NonNullable<Json>
          organization_id: string
          question: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          creator_contact_id?: string | null
          group_id: string
          id?: string
          message_id: string
          option_roles?: NonNullable<Json>
          options?: NonNullable<Json>
          organization_id: string
          question: string
          sent_at?: string
        }
        Update: {
          created_at?: string
          creator_contact_id?: string | null
          group_id?: string
          id?: string
          message_id?: string
          option_roles?: NonNullable<Json>
          options?: NonNullable<Json>
          organization_id?: string
          question?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_polls_creator_contact_id_fkey"
            columns: ["creator_contact_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_polls_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_polls_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      branch_org_id: { Args: { p_branch_id: string }; Returns: string }
      course_org_id: { Args: { p_course_id: string }; Returns: string }
      course_profitability: {
        Args: {
          p_branch_id?: string
          p_from: string
          p_organization_id: string
          p_to: string
        }
        Returns: {
          branch_name: string
          course_id: string
          course_name: string
          credit_count: number
          dance_type_name: string
          instructor_cost: number
          present_count: number
          revenue: number
          session_count: number
        }[]
      }
      get_user_organization_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      instructor_org_id: { Args: { p_instructor_id: string }; Returns: string }
      instructor_pay_balances: {
        Args: { p_from: string; p_organization_id: string; p_to: string }
        Returns: {
          adjustments: number
          earned: number
          instructor_id: string
          lesson_count: number
          opening: number
          paid: number
        }[]
      }
      session_org_id: { Args: { p_session_id: string }; Returns: string }
      student_org_id: { Args: { p_student_id: string }; Returns: string }
      user_co_member_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      user_org_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      user_org_ids_with_role: { Args: { roles: string[] }; Returns: string[] }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
