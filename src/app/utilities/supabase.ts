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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      attendance: {
        Row: {
          duty_required: number | null
          duty_urgent_sent_at: string | null
          duty_alert_sent_at: string | null
          attachment_name: string | null
          attachment_url: string | null
          checklist: Json | null
          conductors: Json | null
          created_at: string | null
          created_by: string | null
          criticalPlayers: number[] | null
          date: string | null
          deadline: string | null
          description: string | null
          duration_days: number | null
          end_time: string | null
          excused: string[]
          files_folder: string | null
          id: number
          img: string | null
          notes: string | null
          plan: Json | null
          playerNotes: Json | null
          players: Json | null
          archived: boolean
          archived_at: string | null
          archived_by: string | null
          save_in_history: boolean | null
          share_plan: boolean | null
          share_key: string | null
          share_edit_key: string | null
          songs: number[]
          start_time: string | null
          tenantId: number
          type: string | null
          type_id: string | null
          typeInfo: string | null
        }
        Insert: {
          duty_required?: number | null
          duty_urgent_sent_at?: string | null
          duty_alert_sent_at?: string | null
          attachment_name?: string | null
          attachment_url?: string | null
          checklist?: Json | null
          conductors?: Json | null
          created_at?: string | null
          created_by?: string | null
          criticalPlayers?: number[] | null
          date?: string | null
          deadline?: string | null
          description?: string | null
          duration_days?: number | null
          end_time?: string | null
          excused?: string[]
          files_folder?: string | null
          id?: number
          img?: string | null
          notes?: string | null
          plan?: Json | null
          playerNotes?: Json | null
          players?: Json | null
          archived?: boolean
          archived_at?: string | null
          archived_by?: string | null
          save_in_history?: boolean | null
          share_plan?: boolean | null
          share_key?: string | null
          share_edit_key?: string | null
          songs?: number[]
          start_time?: string | null
          tenantId: number
          type?: string | null
          type_id?: string | null
          typeInfo?: string | null
        }
        Update: {
          duty_required?: number | null
          duty_urgent_sent_at?: string | null
          duty_alert_sent_at?: string | null
          attachment_name?: string | null
          attachment_url?: string | null
          checklist?: Json | null
          conductors?: Json | null
          created_at?: string | null
          created_by?: string | null
          criticalPlayers?: number[] | null
          date?: string | null
          deadline?: string | null
          description?: string | null
          duration_days?: number | null
          end_time?: string | null
          excused?: string[]
          files_folder?: string | null
          id?: number
          img?: string | null
          notes?: string | null
          plan?: Json | null
          playerNotes?: Json | null
          players?: Json | null
          archived?: boolean
          archived_at?: string | null
          archived_by?: string | null
          save_in_history?: boolean | null
          share_plan?: boolean | null
          share_key?: string | null
          share_edit_key?: string | null
          songs?: number[]
          start_time?: string | null
          tenantId?: number
          type?: string | null
          type_id?: string | null
          typeInfo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_type_id_fkey"
            columns: ["type_id"]
            isOneToOne: false
            referencedRelation: "attendance_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_attendance_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_types: {
        Row: {
          duty_mode: boolean
          duty_required: number
          duty_self_signup: boolean
          duty_confirm_reminder_days: number | null
          duty_notify_understaffed: boolean
          duty_urgent_hours: number | null
          additional_fields_filter: Json | null
          all_day: boolean | null
          available_statuses: number[]
          checklist: Json | null
          color: string | null
          created_at: string
          default_plan: Json | null
          default_status: number | null
          duration_days: number | null
          end_time: string | null
          hide_name: boolean
          highlight: boolean
          id: string
          include_in_average: boolean | null
          index: number | null
          manage_songs: boolean | null
          name: string | null
          notification: boolean | null
          planning_prefix_instance_name: boolean | null
          planning_title: string | null
          relevant_groups: number[] | null
          reminders: number[] | null
          start_time: string | null
          tenant_id: number | null
          visible: boolean
          registration_fields: Json | null
        }
        Insert: {
          duty_mode?: boolean
          duty_required?: number
          duty_self_signup?: boolean
          duty_confirm_reminder_days?: number | null
          duty_notify_understaffed?: boolean
          duty_urgent_hours?: number | null
          additional_fields_filter?: Json | null
          all_day?: boolean | null
          available_statuses?: number[]
          checklist?: Json | null
          color?: string | null
          created_at?: string
          default_plan?: Json | null
          default_status?: number | null
          duration_days?: number | null
          end_time?: string | null
          hide_name?: boolean
          highlight?: boolean
          id?: string
          include_in_average?: boolean | null
          index?: number | null
          manage_songs?: boolean | null
          name?: string | null
          notification?: boolean | null
          planning_prefix_instance_name?: boolean | null
          planning_title?: string | null
          relevant_groups?: number[] | null
          reminders?: number[] | null
          start_time?: string | null
          tenant_id?: number | null
          visible?: boolean
          registration_fields?: Json | null
        }
        Update: {
          duty_mode?: boolean
          duty_required?: number
          duty_self_signup?: boolean
          duty_confirm_reminder_days?: number | null
          duty_notify_understaffed?: boolean
          duty_urgent_hours?: number | null
          additional_fields_filter?: Json | null
          all_day?: boolean | null
          available_statuses?: number[]
          checklist?: Json | null
          color?: string | null
          created_at?: string
          default_plan?: Json | null
          default_status?: number | null
          duration_days?: number | null
          end_time?: string | null
          hide_name?: boolean
          highlight?: boolean
          id?: string
          include_in_average?: boolean | null
          index?: number | null
          manage_songs?: boolean | null
          name?: string | null
          notification?: boolean | null
          planning_prefix_instance_name?: boolean | null
          planning_title?: string | null
          relevant_groups?: number[] | null
          reminders?: number[] | null
          start_time?: string | null
          tenant_id?: number | null
          visible?: boolean
          registration_fields?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "attendanceTypes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      churches: {
        Row: {
          created_at: string
          created_from: string | null
          id: string
          name: string | null
        }
        Insert: {
          created_at?: string
          created_from?: string | null
          id?: string
          name?: string | null
        }
        Update: {
          created_at?: string
          created_from?: string | null
          id?: string
          name?: string | null
        }
        Relationships: []
      }
      conductors: {
        Row: {
          appId: string | null
          birthday: string | null
          correctBirthday: boolean | null
          created_at: string | null
          email: string | null
          firstName: string | null
          id: number
          img: string | null
          joined: string | null
          lastName: string | null
          left: string | null
          notes: string | null
          tenantId: number
        }
        Insert: {
          appId?: string | null
          birthday?: string | null
          correctBirthday?: boolean | null
          created_at?: string | null
          email?: string | null
          firstName?: string | null
          id?: number
          img?: string | null
          joined?: string | null
          lastName?: string | null
          left?: string | null
          notes?: string | null
          tenantId: number
        }
        Update: {
          appId?: string | null
          birthday?: string | null
          correctBirthday?: boolean | null
          created_at?: string | null
          email?: string | null
          firstName?: string | null
          id?: number
          img?: string | null
          joined?: string | null
          lastName?: string | null
          left?: string | null
          notes?: string | null
          tenantId?: number
        }
        Relationships: [
          {
            foreignKeyName: "public_conductors_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      device_tokens: {
        Row: {
          created_at: string | null
          id: string
          platform: string
          token: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          platform: string
          token: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          platform?: string
          token?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      feedback: {
        Row: {
          anonymous: boolean | null
          created_at: string
          id: number
          message: string | null
          phone: string | null
          rating: number | null
          tenant_id: number | null
          user_id: string | null
        }
        Insert: {
          anonymous?: boolean | null
          created_at?: string
          id?: number
          message?: string | null
          phone?: string | null
          rating?: number | null
          tenant_id?: number | null
          user_id?: string | null
        }
        Update: {
          anonymous?: boolean | null
          created_at?: string
          id?: number
          message?: string | null
          phone?: string | null
          rating?: number | null
          tenant_id?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      group_categories: {
        Row: {
          created_at: string
          id: number
          name: string | null
          sort_order: number | null
          tenant_id: number | null
        }
        Insert: {
          created_at?: string
          id?: number
          name?: string | null
          sort_order?: number | null
          tenant_id?: number | null
        }
        Update: {
          created_at?: string
          id?: number
          name?: string | null
          sort_order?: number | null
          tenant_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "group_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      history: {
        Row: {
          attendance_id: number | null
          created_at: string | null
          date: string | null
          id: number
          otherConductor: string | null
          person_id: number | null
          songId: number | null
          tenantId: number | null
          visible: boolean | null
        }
        Insert: {
          attendance_id?: number | null
          created_at?: string | null
          date?: string | null
          id?: number
          otherConductor?: string | null
          person_id?: number | null
          songId?: number | null
          tenantId?: number | null
          visible?: boolean | null
        }
        Update: {
          attendance_id?: number | null
          created_at?: string | null
          date?: string | null
          id?: number
          otherConductor?: string | null
          person_id?: number | null
          songId?: number | null
          tenantId?: number | null
          visible?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "history_attendance_id_fkey"
            columns: ["attendance_id"]
            isOneToOne: false
            referencedRelation: "attendance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "history_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "player"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "history_songId_fkey"
            columns: ["songId"]
            isOneToOne: false
            referencedRelation: "songs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_history_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      instruments: {
        Row: {
          category: number | null
          clefs: string[] | null
          created_at: string | null
          id: number
          legacyId: number | null
          maingroup: boolean | null
          name: string | null
          notes: string | null
          range: string | null
          sort_order: number | null
          synonyms: string | null
          tenantId: number
          tuning: string | null
        }
        Insert: {
          category?: number | null
          clefs?: string[] | null
          created_at?: string | null
          id?: number
          legacyId?: number | null
          maingroup?: boolean | null
          name?: string | null
          notes?: string | null
          range?: string | null
          sort_order?: number | null
          synonyms?: string | null
          tenantId: number
          tuning?: string | null
        }
        Update: {
          category?: number | null
          clefs?: string[] | null
          created_at?: string | null
          id?: number
          legacyId?: number | null
          maingroup?: boolean | null
          name?: string | null
          notes?: string | null
          range?: string | null
          sort_order?: number | null
          synonyms?: string | null
          tenantId?: number
          tuning?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "instruments_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "group_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_instruments_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_content: {
        Row: {
          content_html: string
          id: number
          updated_at: string
        }
        Insert: {
          content_html: string
          id: number
          updated_at?: string
        }
        Update: {
          content_html?: string
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      live_activity_tokens: {
        Row: {
          attendance_id: number
          id: string
          kind: string
          plan_key: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          attendance_id?: number
          id?: string
          kind: string
          plan_key?: string
          platform?: string
          token: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          attendance_id?: number
          id?: string
          kind?: string
          plan_key?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      meetings: {
        Row: {
          attendees: number[] | null
          created_at: string | null
          date: string | null
          id: number
          notes: string | null
          tenantId: number | null
        }
        Insert: {
          attendees?: number[] | null
          created_at?: string | null
          date?: string | null
          id?: number
          notes?: string | null
          tenantId?: number | null
        }
        Update: {
          attendees?: number[] | null
          created_at?: string | null
          date?: string | null
          id?: number
          notes?: string | null
          tenantId?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "public_meetings_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          duties: boolean | null
          language: string | null
          live_activity: boolean | null
          birthdays: boolean
          checklist: boolean | null
          created_at: string
          criticals: boolean | null
          enabled: boolean
          enabled_tenants: number[] | null
          id: string
          push_enabled: boolean | null
          registrations: boolean | null
          reminders: boolean | null
          signins: boolean
          signouts: boolean
          telegram_chat_id: string | null
          updates: boolean | null
        }
        Insert: {
          duties?: boolean | null
          language?: string | null
          live_activity?: boolean | null
          birthdays?: boolean
          checklist?: boolean | null
          created_at?: string
          criticals?: boolean | null
          enabled?: boolean
          enabled_tenants?: number[] | null
          id: string
          push_enabled?: boolean | null
          registrations?: boolean | null
          reminders?: boolean | null
          signins?: boolean
          signouts?: boolean
          telegram_chat_id?: string | null
          updates?: boolean | null
        }
        Update: {
          duties?: boolean | null
          language?: string | null
          live_activity?: boolean | null
          birthdays?: boolean
          checklist?: boolean | null
          created_at?: string
          criticals?: boolean | null
          enabled?: boolean
          enabled_tenants?: number[] | null
          id?: string
          push_enabled?: boolean | null
          registrations?: boolean | null
          reminders?: boolean | null
          signins?: boolean
          signouts?: boolean
          telegram_chat_id?: string | null
          updates?: boolean | null
        }
        Relationships: []
      }
      parents: {
        Row: {
          appId: string | null
          created_at: string
          email: string | null
          firstName: string | null
          id: number
          lastName: string | null
          tenantId: number | null
        }
        Insert: {
          appId?: string | null
          created_at?: string
          email?: string | null
          firstName?: string | null
          id?: number
          lastName?: string | null
          tenantId?: number | null
        }
        Update: {
          appId?: string | null
          created_at?: string
          email?: string | null
          firstName?: string | null
          id?: number
          lastName?: string | null
          tenantId?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "parents_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      person_attendances: {
        Row: {
          duty_state: string | null
          duty_assigned_by: string | null
          duty_assigned_at: string | null
          duty_reminder_sent: boolean
          attendance_id: number
          changed_at: string | null
          changed_by: string | null
          id: string
          notes: string | null
          person_id: number
          status: number
          registration_answers: Json | null
        }
        Insert: {
          duty_state?: string | null
          duty_assigned_by?: string | null
          duty_assigned_at?: string | null
          duty_reminder_sent?: boolean
          attendance_id: number
          changed_at?: string | null
          changed_by?: string | null
          id?: string
          notes?: string | null
          person_id: number
          status: number
          registration_answers?: Json | null
        }
        Update: {
          duty_state?: string | null
          duty_assigned_by?: string | null
          duty_assigned_at?: string | null
          duty_reminder_sent?: boolean
          attendance_id?: number
          changed_at?: string | null
          changed_by?: string | null
          id?: string
          notes?: string | null
          person_id?: number
          status?: number
          registration_answers?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "person_attendances_attendance_id_fkey"
            columns: ["attendance_id"]
            isOneToOne: false
            referencedRelation: "attendance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_attendances_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "player"
            referencedColumns: ["id"]
          },
        ]
      }
      player: {
        Row: {
          additional_fields: Json | null
          appId: string | null
          birthday: string | null
          correctBirthday: boolean | null
          created_at: string | null
          criticalReason: number | null
          email: string | null
          examinee: boolean | null
          firstName: string | null
          hasTeacher: boolean | null
          history: Json | null
          id: number
          img: string | null
          instrument: number | null
          instruments: string | null
          isCritical: boolean | null
          isLeader: boolean | null
          joined: string | null
          lastName: string | null
          lastSolve: string | null
          left: string | null
          legacyConductorId: number | null
          legacyId: number | null
          notes: string | null
          otherExercise: string | null
          otherOrchestras: string[] | null
          global_person_id: string | null
          parent_id: number | null
          paused: boolean | null
          paused_until: string | null
          pending: boolean | null
          phone: string | null
          playsSince: string | null
          range: string | null
          self_register: boolean | null
          shift_id: string | null
          shift_name: string | null
          shift_start: string | null
          teacher: number | null
          tenantId: number
          testResult: string | null
        }
        Insert: {
          additional_fields?: Json | null
          appId?: string | null
          birthday?: string | null
          correctBirthday?: boolean | null
          created_at?: string | null
          criticalReason?: number | null
          email?: string | null
          examinee?: boolean | null
          firstName?: string | null
          hasTeacher?: boolean | null
          history?: Json | null
          id?: number
          img?: string | null
          instrument?: number | null
          instruments?: string | null
          isCritical?: boolean | null
          isLeader?: boolean | null
          joined?: string | null
          lastName?: string | null
          lastSolve?: string | null
          left?: string | null
          legacyConductorId?: number | null
          legacyId?: number | null
          notes?: string | null
          otherExercise?: string | null
          otherOrchestras?: string[] | null
          global_person_id?: string | null
          parent_id?: number | null
          paused?: boolean | null
          paused_until?: string | null
          pending?: boolean | null
          phone?: string | null
          playsSince?: string | null
          range?: string | null
          self_register?: boolean | null
          shift_id?: string | null
          shift_name?: string | null
          shift_start?: string | null
          teacher?: number | null
          tenantId: number
          testResult?: string | null
        }
        Update: {
          additional_fields?: Json | null
          appId?: string | null
          birthday?: string | null
          correctBirthday?: boolean | null
          created_at?: string | null
          criticalReason?: number | null
          email?: string | null
          examinee?: boolean | null
          firstName?: string | null
          hasTeacher?: boolean | null
          history?: Json | null
          id?: number
          img?: string | null
          instrument?: number | null
          instruments?: string | null
          isCritical?: boolean | null
          isLeader?: boolean | null
          joined?: string | null
          lastName?: string | null
          lastSolve?: string | null
          left?: string | null
          legacyConductorId?: number | null
          legacyId?: number | null
          notes?: string | null
          otherExercise?: string | null
          otherOrchestras?: string[] | null
          global_person_id?: string | null
          parent_id?: number | null
          paused?: boolean | null
          paused_until?: string | null
          pending?: boolean | null
          phone?: string | null
          playsSince?: string | null
          range?: string | null
          self_register?: boolean | null
          shift_id?: string | null
          shift_name?: string | null
          shift_start?: string | null
          teacher?: number | null
          tenantId?: number
          testResult?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_instrument_fkey"
            columns: ["instrument"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "parents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_teacher_fkey"
            columns: ["teacher"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_player_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          created_at: string
          id: number
          message: string | null
          phone: string | null
          tenant_id: number | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: number
          message?: string | null
          phone?: string | null
          tenant_id?: number | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          message?: string | null
          phone?: string | null
          tenant_id?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "questions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      scores: {
        Row: {
          created_at: string | null
          id: number
          name: string | null
          tenantId: number | null
        }
        Insert: {
          created_at?: string | null
          id?: number
          name?: string | null
          tenantId?: number | null
        }
        Update: {
          created_at?: string | null
          id?: number
          name?: string | null
          tenantId?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "public_scores_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          created_at: string
          definition: Json[] | null
          description: string | null
          id: string
          name: string | null
          shifts: Json[] | null
          tenant_id: number | null
        }
        Insert: {
          created_at?: string
          definition?: Json[] | null
          description?: string | null
          id?: string
          name?: string | null
          shifts?: Json[] | null
          tenant_id?: number | null
        }
        Update: {
          created_at?: string
          definition?: Json[] | null
          description?: string | null
          id?: string
          name?: string | null
          shifts?: Json[] | null
          tenant_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "shifts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      song_categories: {
        Row: {
          created_at: string
          id: string
          index: number | null
          name: string
          tenant_id: number
        }
        Insert: {
          created_at?: string
          id?: string
          index?: number | null
          name: string
          tenant_id: number
        }
        Update: {
          created_at?: string
          id?: string
          index?: number | null
          name?: string
          tenant_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "song_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_plans: {
        Row: {
          id: string
          edit_key: string
          plan_title: string | null
          date: string | null
          time: string | null
          end_time: string | null
          fields: Json | null
          branding_id: string | null
          creator_user_id: string | null
          created_at: string | null
        }
        Insert: {
          id: string
          edit_key: string
          plan_title?: string | null
          date?: string | null
          time?: string | null
          end_time?: string | null
          fields?: Json | null
          branding_id?: string | null
          creator_user_id?: string | null
          created_at?: string | null
        }
        Update: {
          id?: string
          edit_key?: string
          plan_title?: string | null
          date?: string | null
          time?: string | null
          end_time?: string | null
          fields?: Json | null
          branding_id?: string | null
          creator_user_id?: string | null
          created_at?: string | null
        }
        Relationships: []
      }
      songs: {
        Row: {
          category: string | null
          category_ids: string[] | null
          created_at: string | null
          difficulty: number | null
          files: Json[] | null
          id: number
          instrument_ids: number[] | null
          instruments: number[] | null
          legacyId: number | null
          link: string | null
          name: string | null
          number: number | null
          prefix: string | null
          tenantId: number | null
          withChoir: boolean | null
          withOrchestra: boolean | null
          withSolo: boolean | null
        }
        Insert: {
          category?: string | null
          category_ids?: string[] | null
          created_at?: string | null
          difficulty?: number | null
          files?: Json[] | null
          id?: number
          instrument_ids?: number[] | null
          instruments?: number[] | null
          legacyId?: number | null
          link?: string | null
          name?: string | null
          number?: number | null
          prefix?: string | null
          tenantId?: number | null
          withChoir?: boolean | null
          withOrchestra?: boolean | null
          withSolo?: boolean | null
        }
        Update: {
          category?: string | null
          category_ids?: string[] | null
          created_at?: string | null
          difficulty?: number | null
          files?: Json[] | null
          id?: number
          instrument_ids?: number[] | null
          instruments?: number[] | null
          legacyId?: number | null
          link?: string | null
          name?: string | null
          number?: number | null
          prefix?: string | null
          tenantId?: number | null
          withChoir?: boolean | null
          withOrchestra?: boolean | null
          withSolo?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "public_songs_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "songs_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "song_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      teachers: {
        Row: {
          created_at: string
          id: number
          instruments: number[] | null
          legacyId: number | null
          name: string | null
          notes: string | null
          number: string | null
          private: boolean | null
          tenantId: number | null
        }
        Insert: {
          created_at?: string
          id?: number
          instruments?: number[] | null
          legacyId?: number | null
          name?: string | null
          notes?: string | null
          number?: string | null
          private?: boolean | null
          tenantId?: number | null
        }
        Update: {
          created_at?: string
          id?: number
          instruments?: number[] | null
          legacyId?: number | null
          name?: string | null
          notes?: string | null
          number?: string | null
          private?: boolean | null
          tenantId?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "public_teachers_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_group_tenants: {
        Row: {
          created_at: string
          id: number
          tenant_group: number | null
          tenant_id: number | null
        }
        Insert: {
          created_at?: string
          id?: number
          tenant_group?: number | null
          tenant_id?: number | null
        }
        Update: {
          created_at?: string
          id?: number
          tenant_group?: number | null
          tenant_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_group_tenants_tenant_group_fkey"
            columns: ["tenant_group"]
            isOneToOne: false
            referencedRelation: "tenant_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_group_tenants_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_group_person_fields: {
        Row: {
          created_at: string
          field_id: string
          id: number
          person_key: string
          tenant_group: number
          updated_at: string
          value: Json | null
        }
        Insert: {
          created_at?: string
          field_id: string
          id?: number
          person_key: string
          tenant_group: number
          updated_at?: string
          value?: Json | null
        }
        Update: {
          created_at?: string
          field_id?: string
          id?: number
          person_key?: string
          tenant_group?: number
          updated_at?: string
          value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_group_person_fields_tenant_group_fkey"
            columns: ["tenant_group"]
            isOneToOne: false
            referencedRelation: "tenant_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_groups: {
        Row: {
          additional_fields: Json[] | null
          created_at: string
          id: number
          name: string | null
        }
        Insert: {
          additional_fields?: Json[] | null
          created_at?: string
          id?: number
          name?: string | null
        }
        Update: {
          additional_fields?: Json[] | null
          created_at?: string
          id?: number
          name?: string | null
        }
        Relationships: []
      }
      tenant_role_permissions: {
        Row: {
          attendance_all_groups: boolean
          attendance_create: boolean
          checklist_view: boolean
          created_at: string
          id: number
          player_notes_view: boolean
          role: number
          tenant_id: number
        }
        Insert: {
          attendance_all_groups?: boolean
          attendance_create?: boolean
          checklist_view?: boolean
          created_at?: string
          id?: number
          player_notes_view?: boolean
          role: number
          tenant_id: number
        }
        Update: {
          attendance_all_groups?: boolean
          attendance_create?: boolean
          checklist_view?: boolean
          created_at?: string
          id?: number
          player_notes_view?: boolean
          role?: number
          tenant_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "tenant_role_permissions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          absence_reasons: string[] | null
          additional_fields: Json[] | null
          auto_approve_registrations: boolean | null
          betaProgram: boolean
          branding_text: string | null
          created_at: string
          critical_rules: Json | null
          id: number
          late_reasons: string[] | null
          logo_url: string | null
          longName: string | null
          maintainTeachers: boolean | null
          parents: boolean | null
          practiceEnd: string | null
          practiceStart: string | null
          region: string | null
          register_id: string | null
          registration_fields: string[] | null
          seasonStart: string | null
          shift_excused_as_present: boolean
          show_all_attendances: boolean | null
          default_language: string
          duty_view: boolean
          files_enabled: boolean
          files_shared: boolean
          files_max_bytes: number | null
          show_all_attendances_info_text: string | null
          shortName: string | null
          showHolidays: boolean | null
          showMembersList: boolean | null
          song_sharing_id: string | null
          timezone: string | null
          type: string | null
          withExcuses: boolean | null
        }
        Insert: {
          absence_reasons?: string[] | null
          additional_fields?: Json[] | null
          auto_approve_registrations?: boolean | null
          betaProgram?: boolean
          branding_text?: string | null
          created_at?: string
          critical_rules?: Json | null
          id?: number
          late_reasons?: string[] | null
          logo_url?: string | null
          longName?: string | null
          maintainTeachers?: boolean | null
          parents?: boolean | null
          practiceEnd?: string | null
          practiceStart?: string | null
          region?: string | null
          register_id?: string | null
          registration_fields?: string[] | null
          seasonStart?: string | null
          shift_excused_as_present?: boolean
          show_all_attendances?: boolean | null
          default_language?: string
          duty_view?: boolean
          files_enabled?: boolean
          files_shared?: boolean
          files_max_bytes?: number | null
          show_all_attendances_info_text?: string | null
          shortName?: string | null
          showHolidays?: boolean | null
          showMembersList?: boolean | null
          song_sharing_id?: string | null
          timezone?: string | null
          type?: string | null
          withExcuses?: boolean | null
        }
        Update: {
          absence_reasons?: string[] | null
          additional_fields?: Json[] | null
          auto_approve_registrations?: boolean | null
          betaProgram?: boolean
          branding_text?: string | null
          created_at?: string
          critical_rules?: Json | null
          id?: number
          late_reasons?: string[] | null
          logo_url?: string | null
          longName?: string | null
          maintainTeachers?: boolean | null
          parents?: boolean | null
          practiceEnd?: string | null
          practiceStart?: string | null
          region?: string | null
          register_id?: string | null
          registration_fields?: string[] | null
          seasonStart?: string | null
          shift_excused_as_present?: boolean
          show_all_attendances?: boolean | null
          default_language?: string
          duty_view?: boolean
          files_enabled?: boolean
          files_shared?: boolean
          files_max_bytes?: number | null
          show_all_attendances_info_text?: string | null
          shortName?: string | null
          showHolidays?: boolean | null
          showMembersList?: boolean | null
          song_sharing_id?: string | null
          timezone?: string | null
          type?: string | null
          withExcuses?: boolean | null
        }
        Relationships: []
      }
      tenantUsers: {
        Row: {
          created_at: string
          email: string | null
          favorite: boolean | null
          id: number
          parent_id: number | null
          role: number
          tenantId: number
          userId: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          favorite?: boolean | null
          id?: number
          parent_id?: number | null
          role: number
          tenantId: number
          userId: string
        }
        Update: {
          created_at?: string
          email?: string | null
          favorite?: boolean | null
          id?: number
          parent_id?: number | null
          role?: number
          tenantId?: number
          userId?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_tenantUsers_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenantUsers_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "parents"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_events: {
        Row: {
          created_at: string
          device_type: string | null
          event_name: string
          id: string
          properties: Json | null
          tenant_id: number | null
        }
        Insert: {
          created_at?: string
          device_type?: string | null
          event_name: string
          id?: string
          properties?: Json | null
          tenant_id?: number | null
        }
        Update: {
          created_at?: string
          device_type?: string | null
          event_name?: string
          id?: string
          properties?: Json | null
          tenant_id?: number | null
        }
        Relationships: []
      }
      user_notifications: {
        Row: {
          body: string
          channels: string[]
          created_at: string
          data: Json
          email: string | null
          id: string
          read: boolean
          tenantId: number
          title: string
          type: string
          user_id: string | null
        }
        Insert: {
          body: string
          channels?: string[]
          created_at?: string
          data?: Json
          email?: string | null
          id?: string
          read?: boolean
          tenantId: number
          title: string
          type: string
          user_id?: string | null
        }
        Update: {
          body?: string
          channels?: string[]
          created_at?: string
          data?: Json
          email?: string | null
          id?: string
          read?: boolean
          tenantId?: number
          title?: string
          type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      viewers: {
        Row: {
          appId: string | null
          created_at: string
          email: string | null
          firstName: string | null
          id: number
          lastName: string | null
          tenantId: number | null
        }
        Insert: {
          appId?: string | null
          created_at?: string
          email?: string | null
          firstName?: string | null
          id?: number
          lastName?: string | null
          tenantId?: number | null
        }
        Update: {
          appId?: string | null
          created_at?: string
          email?: string | null
          firstName?: string | null
          id?: number
          lastName?: string | null
          tenantId?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "public_viewers_tenantId_fkey"
            columns: ["tenantId"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      evaluate_critical_rules_attendances: {
        Args: { p_end: string; p_start: string; p_tenant_id: number }
        Returns: {
          attendance_date: string
          attendance_id: number
          attendance_type_id: string
          id: string
          person_id: number
          status: number
        }[]
      }
      get_active_players_with_attendance: {
        Args: { p_tenant_id: number }
        Returns: Json
      }
      public_register_tenant: {
        Args: { p_register_id: string }
        Returns: Json
      }
      public_register_groups: {
        Args: { p_register_id: string }
        Returns: Json
      }
      tenant_register_id: {
        Args: { p_tenant_id: number }
        Returns: string | null
      }
      get_user_id_by_email: {
        Args: { email: string }
        Returns: {
          id: string
        }[]
      }
      select_todays_birthdays: {
        Args: { p_day: number; p_month: number }
        Returns: {
          birthday: string
          firstName: string
          id: number
          lastName: string
          tenantId: number
        }[]
      }
      usage_events_by_device: {
        Args: { p_events: string[]; p_since: string }
        Returns: {
          count: number
          device_type: string
        }[]
      }
      usage_events_by_name: {
        Args: { p_events: string[]; p_since: string }
        Returns: {
          count: number
          event_name: string
        }[]
      }
      usage_events_by_tenant: {
        Args: { p_events: string[]; p_since: string }
        Returns: {
          count: number
          tenant_id: number
        }[]
      }
      usage_events_per_day: {
        Args: { p_events: string[]; p_since: string }
        Returns: {
          count: number
          day: string
        }[]
      }
      usage_kpis: {
        Args: { p_events: string[]; p_since: string }
        Returns: {
          active_tenants_7d: number
          distinct_tenants: number
          total_events: number
        }[]
      }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
