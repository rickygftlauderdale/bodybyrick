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
      assignments: {
        Row: {
          client_id: string
          coach_id: string
          created_at: string
          id: string
          note: string
          scheduled_date: string
          status: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          coach_id?: string
          created_at?: string
          id?: string
          note?: string
          scheduled_date?: string
          status?: string
          template_id: string
        }
        Update: {
          client_id?: string
          coach_id?: string
          created_at?: string
          id?: string
          note?: string
          scheduled_date?: string
          status?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "workout_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_api_keys: {
        Row: {
          client_id: string
          created_at: string
          id: string
          key_hash: string
          label: string
          last_four: string
          last_used_at: string | null
          request_count: number
          revoked_at: string | null
          scopes: string[]
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          key_hash: string
          label?: string
          last_four: string
          last_used_at?: string | null
          request_count?: number
          revoked_at?: string | null
          scopes?: string[]
          window_started_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          key_hash?: string
          label?: string
          last_four?: string
          last_used_at?: string | null
          request_count?: number
          revoked_at?: string | null
          scopes?: string[]
          window_started_at?: string
        }
        Relationships: []
      }
      assistant_food_logs: {
        Row: {
          client_id: string
          created_at: string
          request_id: string
          response: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          request_id: string
          response: NonNullable<Json>
        }
        Update: {
          client_id?: string
          created_at?: string
          request_id?: string
          response?: NonNullable<Json>
        }
        Relationships: []
      }
      assistant_template_receipts: {
        Row: {
          client_id: string
          created_at: string
          request_id: string
          response: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          request_id: string
          response: NonNullable<Json>
        }
        Update: {
          client_id?: string
          created_at?: string
          request_id?: string
          response?: NonNullable<Json>
        }
        Relationships: []
      }
      assistant_workout_logs: {
        Row: {
          client_id: string
          created_at: string
          request_id: string
          response: NonNullable<Json>
          session_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          request_id: string
          response: NonNullable<Json>
          session_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          request_id?: string
          response?: NonNullable<Json>
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_workout_logs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_workout_plans: {
        Row: {
          client_id: string
          created_at: string
          request_id: string
          response: NonNullable<Json>
          workout_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          request_id: string
          response: NonNullable<Json>
          workout_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          request_id?: string
          response?: NonNullable<Json>
          workout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_workout_plans_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "client_workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      bbr_template_import_payload: {
        Row: {
          id: string
          seed: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id: string
          seed: NonNullable<Json>
        }
        Update: {
          id?: string
          seed?: NonNullable<Json>
        }
        Relationships: []
      }
      checkins: {
        Row: {
          answers: NonNullable<Json>
          client_id: string
          coach_id: string | null
          coach_reply: string
          created_at: string
          id: string
          photo_paths: string[]
          replied_at: string | null
          summary: string
          video_path: string | null
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          client_id?: string
          coach_id?: string | null
          coach_reply?: string
          created_at?: string
          id?: string
          photo_paths?: string[]
          replied_at?: string | null
          summary: string
          video_path?: string | null
        }
        Update: {
          answers?: NonNullable<Json>
          client_id?: string
          coach_id?: string | null
          coach_reply?: string
          created_at?: string
          id?: string
          photo_paths?: string[]
          replied_at?: string | null
          summary?: string
          video_path?: string | null
        }
        Relationships: []
      }
      client_billing_exceptions: {
        Row: {
          client_id: string
          coach_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          coach_id: string
          created_at?: string
        }
        Update: {
          client_id?: string
          coach_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_billing_exceptions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_billing_exceptions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      client_blocks: {
        Row: {
          id: string
          kind: string
          label: string
          position: number
          section_type: string
          source_block_id: string | null
          workout_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          kind?: string
          label?: string
          position?: number
          section_type?: string
          source_block_id?: string | null
          workout_id: string
        }
        Update: {
          id?: string
          kind?: string
          label?: string
          position?: number
          section_type?: string
          source_block_id?: string | null
          workout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_blocks_source_block_id_fkey"
            columns: ["source_block_id"]
            isOneToOne: false
            referencedRelation: "program_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_blocks_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "client_workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      client_exercises: {
        Row: {
          block_id: string
          exercise_id: string | null
          id: string
          instructions: string
          name: string
          notes: string
          original_exercise_id: string | null
          original_exercise_name: string | null
          position: number
          source_exercise_id: string | null
          swapped_at: string | null
          swapped_by: string | null
        }
        ComputedFields: never
        Insert: {
          block_id: string
          exercise_id?: string | null
          id?: string
          instructions?: string
          name: string
          notes?: string
          original_exercise_id?: string | null
          original_exercise_name?: string | null
          position?: number
          source_exercise_id?: string | null
          swapped_at?: string | null
          swapped_by?: string | null
        }
        Update: {
          block_id?: string
          exercise_id?: string | null
          id?: string
          instructions?: string
          name?: string
          notes?: string
          original_exercise_id?: string | null
          original_exercise_name?: string | null
          position?: number
          source_exercise_id?: string | null
          swapped_at?: string | null
          swapped_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_exercises_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "client_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_exercises_original_exercise_id_fkey"
            columns: ["original_exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_exercises_source_exercise_id_fkey"
            columns: ["source_exercise_id"]
            isOneToOne: false
            referencedRelation: "program_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      client_sets: {
        Row: {
          duration_max_sec: number | null
          duration_sec: number | null
          exercise_row_id: string
          id: string
          note: string
          pct_1rm: number | null
          per_side: string | null
          reps_max: number | null
          reps_min: number | null
          rest_max_sec: number | null
          rest_sec: number | null
          rir: number | null
          rir_max: number | null
          rpe: number | null
          rpe_max: number | null
          set_number: number
          source_set_id: string | null
          target_weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          duration_max_sec?: number | null
          duration_sec?: number | null
          exercise_row_id: string
          id?: string
          note?: string
          pct_1rm?: number | null
          per_side?: string | null
          reps_max?: number | null
          reps_min?: number | null
          rest_max_sec?: number | null
          rest_sec?: number | null
          rir?: number | null
          rir_max?: number | null
          rpe?: number | null
          rpe_max?: number | null
          set_number: number
          source_set_id?: string | null
          target_weight_kg?: number | null
        }
        Update: {
          duration_max_sec?: number | null
          duration_sec?: number | null
          exercise_row_id?: string
          id?: string
          note?: string
          pct_1rm?: number | null
          per_side?: string | null
          reps_max?: number | null
          reps_min?: number | null
          rest_max_sec?: number | null
          rest_sec?: number | null
          rir?: number | null
          rir_max?: number | null
          rpe?: number | null
          rpe_max?: number | null
          set_number?: number
          source_set_id?: string | null
          target_weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "client_sets_exercise_row_id_fkey"
            columns: ["exercise_row_id"]
            isOneToOne: false
            referencedRelation: "client_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_sets_source_set_id_fkey"
            columns: ["source_set_id"]
            isOneToOne: false
            referencedRelation: "program_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      client_workouts: {
        Row: {
          client_id: string
          coach_id: string
          cover_url: string
          created_at: string
          day: number
          id: string
          instructions: string
          legacy_assignment_id: string | null
          original_date: string | null
          program_name: string
          scheduled_date: string
          source_program_workout_id: string | null
          status: string
          title: string
          week: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          coach_id?: string
          cover_url?: string
          created_at?: string
          day?: number
          id?: string
          instructions?: string
          legacy_assignment_id?: string | null
          original_date?: string | null
          program_name?: string
          scheduled_date?: string
          source_program_workout_id?: string | null
          status?: string
          title?: string
          week?: number
        }
        Update: {
          client_id?: string
          coach_id?: string
          cover_url?: string
          created_at?: string
          day?: number
          id?: string
          instructions?: string
          legacy_assignment_id?: string | null
          original_date?: string | null
          program_name?: string
          scheduled_date?: string
          source_program_workout_id?: string | null
          status?: string
          title?: string
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_workouts_source_program_workout_id_fkey"
            columns: ["source_program_workout_id"]
            isOneToOne: false
            referencedRelation: "program_workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_action_log: {
        Row: {
          args: NonNullable<Json>
          created_at: string
          id: string
          result: NonNullable<Json>
          tool: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          args?: NonNullable<Json>
          created_at?: string
          id?: string
          result?: NonNullable<Json>
          tool: string
          user_id?: string
        }
        Update: {
          args?: NonNullable<Json>
          created_at?: string
          id?: string
          result?: NonNullable<Json>
          tool?: string
          user_id?: string
        }
        Relationships: []
      }
      coach_clients: {
        Row: {
          checkin_interval_weeks: number
          client_id: string
          coach_id: string
          created_at: string
          ends_at: string | null
          id: string
          removal_subscriptions: NonNullable<Json>
          signup_mode: string | null
          status: string
          trial_ends_at: string | null
        }
        ComputedFields: never
        Insert: {
          checkin_interval_weeks?: number
          client_id: string
          coach_id: string
          created_at?: string
          ends_at?: string | null
          id?: string
          removal_subscriptions?: NonNullable<Json>
          signup_mode?: string | null
          status?: string
          trial_ends_at?: string | null
        }
        Update: {
          checkin_interval_weeks?: number
          client_id?: string
          coach_id?: string
          created_at?: string
          ends_at?: string | null
          id?: string
          removal_subscriptions?: NonNullable<Json>
          signup_mode?: string | null
          status?: string
          trial_ends_at?: string | null
        }
        Relationships: []
      }
      coach_invite_links: {
        Row: {
          active: boolean
          coach_id: string
          code: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          coach_id: string
          code: string
          created_at?: string
        }
        Update: {
          active?: boolean
          coach_id?: string
          code?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_invite_links_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_memories: {
        Row: {
          archived_at: string | null
          category: string
          content: string
          created_at: string
          id: string
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category?: string
          content: string
          created_at?: string
          id?: string
          source?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          archived_at?: string | null
          category?: string
          content?: string
          created_at?: string
          id?: string
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      coach_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          input_tokens: number | null
          output_tokens: number | null
          role: string
          thread_id: string
          tool_calls: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          id?: string
          input_tokens?: number | null
          output_tokens?: number | null
          role: string
          thread_id: string
          tool_calls?: NonNullable<Json>
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          input_tokens?: number | null
          output_tokens?: number | null
          role?: string
          thread_id?: string
          tool_calls?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "coach_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_profiles: {
        Row: {
          calories_target: number | null
          carbs_target: number | null
          coaching_style: string | null
          day_cutoff_hour: number
          diet_prefs: string
          equipment: string
          fat_target: number | null
          goals: string
          injuries: string
          protein_target: number | null
          timezone: string
          units: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calories_target?: number | null
          carbs_target?: number | null
          coaching_style?: string | null
          day_cutoff_hour?: number
          diet_prefs?: string
          equipment?: string
          fat_target?: number | null
          goals?: string
          injuries?: string
          protein_target?: number | null
          timezone?: string
          units?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          calories_target?: number | null
          carbs_target?: number | null
          coaching_style?: string | null
          day_cutoff_hour?: number
          diet_prefs?: string
          equipment?: string
          fat_target?: number | null
          goals?: string
          injuries?: string
          protein_target?: number | null
          timezone?: string
          units?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      coach_threads: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      coach_usage: {
        Row: {
          live_seconds: number
          messages: number
          spoken_replies: number
          tokens: number
          usage_date: string
          user_id: string
          voice_notes: number
        }
        ComputedFields: never
        Insert: {
          live_seconds?: number
          messages?: number
          spoken_replies?: number
          tokens?: number
          usage_date: string
          user_id: string
          voice_notes?: number
        }
        Update: {
          live_seconds?: number
          messages?: number
          spoken_replies?: number
          tokens?: number
          usage_date?: string
          user_id?: string
          voice_notes?: number
        }
        Relationships: []
      }
      community_post_comments: {
        Row: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          id: string
          post_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name: string
          body: string
          created_at?: string
          id?: string
          post_id: string
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          created_at?: string
          id?: string
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_post_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      community_post_likes: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_post_likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_post_likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_posts: {
        Row: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          id: string
          is_official: boolean
          is_verified_checkin: boolean
          photo_path: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name: string
          body?: string
          created_at?: string
          id?: string
          is_official?: boolean
          is_verified_checkin?: boolean
          photo_path?: string | null
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          created_at?: string
          id?: string
          is_official?: boolean
          is_verified_checkin?: boolean
          photo_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "community_posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exercise_alternates: {
        Row: {
          alternate_id: string
          exercise_id: string
        }
        ComputedFields: never
        Insert: {
          alternate_id: string
          exercise_id: string
        }
        Update: {
          alternate_id?: string
          exercise_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercise_alternates_alternate_id_fkey"
            columns: ["alternate_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exercise_alternates_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      exercises: {
        Row: {
          created_at: string
          created_by: string
          cues: string
          id: string
          instructions: string
          last_used_at: string | null
          name: string
          tracking_type: string
          updated_at: string
          video_path: string | null
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          cues?: string
          id?: string
          instructions?: string
          last_used_at?: string | null
          name: string
          tracking_type?: string
          updated_at?: string
          video_path?: string | null
          video_url?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          cues?: string
          id?: string
          instructions?: string
          last_used_at?: string | null
          name?: string
          tracking_type?: string
          updated_at?: string
          video_path?: string | null
          video_url?: string | null
        }
        Relationships: []
      }
      food_ai_scan_usage: {
        Row: {
          count: number
          usage_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          usage_date: string
          user_id: string
        }
        Update: {
          count?: number
          usage_date?: string
          user_id?: string
        }
        Relationships: []
      }
      food_diary_entries: {
        Row: {
          amount: number
          calories: number | null
          carbs: number | null
          client_id: string
          created_at: string
          diary_date: string
          fat: number | null
          food: NonNullable<Json>
          id: string
          meal: string
          portion_grams: number | null
          portion_quantity: number | null
          portion_unit: string | null
          protein: number | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          calories?: number | null
          carbs?: number | null
          client_id: string
          created_at?: string
          diary_date: string
          fat?: number | null
          food: NonNullable<Json>
          id?: string
          meal: string
          portion_grams?: number | null
          portion_quantity?: number | null
          portion_unit?: string | null
          protein?: number | null
          unit: string
        }
        Update: {
          amount?: number
          calories?: number | null
          carbs?: number | null
          client_id?: string
          created_at?: string
          diary_date?: string
          fat?: number | null
          food?: NonNullable<Json>
          id?: string
          meal?: string
          portion_grams?: number | null
          portion_quantity?: number | null
          portion_unit?: string | null
          protein?: number | null
          unit?: string
        }
        Relationships: []
      }
      food_diary_favorites: {
        Row: {
          client_id: string
          created_at: string
          food: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          food: NonNullable<Json>
          id?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          food?: NonNullable<Json>
          id?: string
        }
        Relationships: []
      }
      food_diary_targets: {
        Row: {
          calories: number | null
          carbs: number | null
          client_id: string
          coach_id: string
          fat: number | null
          protein: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calories?: number | null
          carbs?: number | null
          client_id: string
          coach_id: string
          fat?: number | null
          protein?: number | null
          updated_at?: string
        }
        Update: {
          calories?: number | null
          carbs?: number | null
          client_id?: string
          coach_id?: string
          fat?: number | null
          protein?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          link: string
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          link?: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          link?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_requests: {
        Row: {
          amount_cents: number
          client_id: string
          coach_id: string
          created_at: string
          environment: string | null
          id: string
          note: string
          paid_at: string | null
          sessions: number
          status: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          client_id: string
          coach_id?: string
          created_at?: string
          environment?: string | null
          id?: string
          note?: string
          paid_at?: string | null
          sessions?: number
          status?: string
        }
        Update: {
          amount_cents?: number
          client_id?: string
          coach_id?: string
          created_at?: string
          environment?: string | null
          id?: string
          note?: string
          paid_at?: string | null
          sessions?: number
          status?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          unit: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          full_name?: string
          id: string
          unit?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          unit?: string
        }
        Relationships: []
      }
      program_blocks: {
        Row: {
          id: string
          kind: string
          label: string
          position: number
          section_type: string
          workout_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          kind?: string
          label?: string
          position?: number
          section_type?: string
          workout_id: string
        }
        Update: {
          id?: string
          kind?: string
          label?: string
          position?: number
          section_type?: string
          workout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_blocks_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "program_workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      program_exercises: {
        Row: {
          assistant_group: string | null
          assistant_target: string | null
          block_id: string
          exercise_id: string | null
          id: string
          instructions: string
          name: string
          notes: string
          position: number
        }
        ComputedFields: never
        Insert: {
          assistant_group?: string | null
          assistant_target?: string | null
          block_id: string
          exercise_id?: string | null
          id?: string
          instructions?: string
          name: string
          notes?: string
          position?: number
        }
        Update: {
          assistant_group?: string | null
          assistant_target?: string | null
          block_id?: string
          exercise_id?: string | null
          id?: string
          instructions?: string
          name?: string
          notes?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "program_exercises_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "program_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      program_sets: {
        Row: {
          duration_max_sec: number | null
          duration_sec: number | null
          exercise_row_id: string
          id: string
          note: string
          pct_1rm: number | null
          per_side: string | null
          reps_max: number | null
          reps_min: number | null
          rest_max_sec: number | null
          rest_sec: number | null
          rir: number | null
          rir_max: number | null
          rpe: number | null
          rpe_max: number | null
          set_number: number
          target_weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          duration_max_sec?: number | null
          duration_sec?: number | null
          exercise_row_id: string
          id?: string
          note?: string
          pct_1rm?: number | null
          per_side?: string | null
          reps_max?: number | null
          reps_min?: number | null
          rest_max_sec?: number | null
          rest_sec?: number | null
          rir?: number | null
          rir_max?: number | null
          rpe?: number | null
          rpe_max?: number | null
          set_number: number
          target_weight_kg?: number | null
        }
        Update: {
          duration_max_sec?: number | null
          duration_sec?: number | null
          exercise_row_id?: string
          id?: string
          note?: string
          pct_1rm?: number | null
          per_side?: string | null
          reps_max?: number | null
          reps_min?: number | null
          rest_max_sec?: number | null
          rest_sec?: number | null
          rir?: number | null
          rir_max?: number | null
          rpe?: number | null
          rpe_max?: number | null
          set_number?: number
          target_weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "program_sets_exercise_row_id_fkey"
            columns: ["exercise_row_id"]
            isOneToOne: false
            referencedRelation: "program_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      program_workouts: {
        Row: {
          created_at: string
          day: number
          id: string
          instructions: string
          program_id: string
          title: string
          week: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day?: number
          id?: string
          instructions?: string
          program_id: string
          title?: string
          week?: number
        }
        Update: {
          created_at?: string
          day?: number
          id?: string
          instructions?: string
          program_id?: string
          title?: string
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "program_workouts_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          archived_at: string | null
          assistant_library: boolean
          coach_id: string
          cover_url: string
          created_at: string
          description: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          assistant_library?: boolean
          coach_id?: string
          cover_url?: string
          created_at?: string
          description?: string
          id?: string
          name: string
        }
        Update: {
          archived_at?: string | null
          assistant_library?: boolean
          coach_id?: string
          cover_url?: string
          created_at?: string
          description?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      session_sets: {
        Row: {
          client_set_id: string | null
          comment: string
          duration_sec: number | null
          exercise_name: string
          exercise_position: number
          id: string
          reps: number | null
          session_id: string
          set_number: number
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          client_set_id?: string | null
          comment?: string
          duration_sec?: number | null
          exercise_name: string
          exercise_position?: number
          id?: string
          reps?: number | null
          session_id: string
          set_number: number
          weight?: number | null
        }
        Update: {
          client_set_id?: string | null
          comment?: string
          duration_sec?: number | null
          exercise_name?: string
          exercise_position?: number
          id?: string
          reps?: number | null
          session_id?: string
          set_number?: number
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "session_sets_client_set_id_fkey"
            columns: ["client_set_id"]
            isOneToOne: false
            referencedRelation: "client_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_sets_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at: string | null
          cancel_at_period_end: boolean
          checkout_verified: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          trial_end: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          checkout_verified?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id: string
          product_id: string
          status?: string
          stripe_customer_id: string
          stripe_subscription_id: string
          trial_end?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          checkout_verified?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          trial_end?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      template_exercises: {
        Row: {
          id: string
          instructions: string
          name: string
          position: number
          target_reps: string
          target_sets: number
          template_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          instructions?: string
          name: string
          position?: number
          target_reps?: string
          target_sets?: number
          template_id: string
        }
        Update: {
          id?: string
          instructions?: string
          name?: string
          position?: number
          target_reps?: string
          target_sets?: number
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "template_exercises_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "workout_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      workout_sessions: {
        Row: {
          assignment_id: string | null
          client_comment: string
          client_id: string
          client_workout_id: string | null
          coach_feedback: string
          coach_id: string | null
          created_at: string
          feedback_at: string | null
          id: string
          name: string
          session_date: string
          status: string
          submitted_at: string | null
          template_id: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_id?: string | null
          client_comment?: string
          client_id?: string
          client_workout_id?: string | null
          coach_feedback?: string
          coach_id?: string | null
          created_at?: string
          feedback_at?: string | null
          id?: string
          name: string
          session_date?: string
          status?: string
          submitted_at?: string | null
          template_id?: string | null
        }
        Update: {
          assignment_id?: string | null
          client_comment?: string
          client_id?: string
          client_workout_id?: string | null
          coach_feedback?: string
          coach_id?: string | null
          created_at?: string
          feedback_at?: string | null
          id?: string
          name?: string
          session_date?: string
          status?: string
          submitted_at?: string | null
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_sessions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: true
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sessions_client_workout_id_fkey"
            columns: ["client_workout_id"]
            isOneToOne: false
            referencedRelation: "client_workouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sessions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "workout_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_templates: {
        Row: {
          coach_id: string
          created_at: string
          description: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string
          created_at?: string
          description?: string
          id?: string
          name: string
        }
        Update: {
          coach_id?: string
          created_at?: string
          description?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_coach_tokens: { Args: { _tokens: number }; Returns: undefined }
      assign_program: {
        Args: { _client: string; _program: string; _start_date: string }
        Returns: string[]
      }
      assistant_template_json: { Args: { _id: string }; Returns: Json }
      bbr_normalize_program_sets: {
        Args: { p_program: string }
        Returns: number
      }
      bbr_parse_set_note: { Args: { p_note: string }; Returns: Json }
      can_read_client_workout: { Args: { _workout: string }; Returns: boolean }
      can_read_exercise_owner: { Args: { _owner: string }; Returns: boolean }
      can_view_template: { Args: { _template: string }; Returns: boolean }
      coach_daily_live_seconds_limit: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      coach_daily_message_limit: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      coach_daily_speech_limit: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      coach_daily_voice_limit: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      coach_log_workout: { Args: { _payload: Json }; Returns: Json }
      coach_of: { Args: { _client: string }; Returns: string }
      coach_plan_workout: { Args: { _payload: Json }; Returns: Json }
      consume_assistant_request: { Args: { _key: string }; Returns: boolean }
      consume_coach_live_seconds: { Args: { _seconds: number }; Returns: Json }
      consume_coach_message: { Args: Record<PropertyKey, never>; Returns: Json }
      consume_coach_speech: { Args: Record<PropertyKey, never>; Returns: Json }
      consume_coach_voice_note: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      consume_food_ai_scan: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      copy_program_workout: {
        Args: { _client: string; _date: string; _source: string }
        Returns: string
      }
      current_membership_price: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      diary_can_read: { Args: { _client: string }; Returns: boolean }
      duplicate_program: { Args: { _program: string }; Returns: string }
      duplicate_program_workout: {
        Args: {
          _day: number
          _program: string
          _week: number
          _workout: string
        }
        Returns: string
      }
      has_ai_coach_access: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      has_coaching_access: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      has_personal_coaching_access: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_coach_of: { Args: { _client: string }; Returns: boolean }
      list_assignable_workouts: {
        Args: Record<PropertyKey, never>
        Returns: {
          day: number
          id: string
          program_name: string
          saved: boolean
          title: string
          week: number
        }[]
      }
      log_assistant_food: {
        Args: { _key: string; _payload: Json }
        Returns: Json
      }
      log_assistant_workout: {
        Args: { _key: string; _payload: Json }
        Returns: Json
      }
      log_assistant_workout_plan: {
        Args: { _key: string; _payload: Json }
        Returns: Json
      }
      my_link_status: { Args: Record<PropertyKey, never>; Returns: string }
      parse_legacy_prescription: { Args: { _text: string }; Returns: Json }
      read_assistant_workout_templates: {
        Args: { _key: string; _payload: Json }
        Returns: Json
      }
      remap_bodybyrick_v2: {
        Args: { p_coach: string; p_plan: Json }
        Returns: Json
      }
      restore_bodybyrick_v2: {
        Args: { p_coach: string; p_seed: Json }
        Returns: Json
      }
      save_assistant_workout_template: {
        Args: { _key: string; _payload: Json }
        Returns: Json
      }
      save_exercise_alternates: {
        Args: { _alternates: string[]; _exercise: string }
        Returns: undefined
      }
      save_workout_changes: {
        Args: { _changes: Json; _client: boolean }
        Returns: undefined
      }
      seed_bodybyrick_library: {
        Args: { p_coach: string; p_library: Json }
        Returns: number
      }
      seed_bodybyrick_program: {
        Args: { p: Json; p_coach: string }
        Returns: boolean
      }
      swap_client_exercise: {
        Args: {
          p_custom_name?: string
          p_exercise_row_id: string
          p_new_exercise_id?: string
          p_notes?: string
          p_sets?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "coach" | "client"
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
    Enums: {
      app_role: ["coach", "client"],
    },
  },
} as const
