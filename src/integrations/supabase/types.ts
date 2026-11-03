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
      checkins: {
        Row: {
          client_id: string
          coach_id: string | null
          coach_reply: string
          created_at: string
          id: string
          photo_paths: string[]
          replied_at: string | null
          summary: string
        }
        Insert: {
          client_id?: string
          coach_id?: string | null
          coach_reply?: string
          created_at?: string
          id?: string
          photo_paths?: string[]
          replied_at?: string | null
          summary: string
        }
        Update: {
          client_id?: string
          coach_id?: string | null
          coach_reply?: string
          created_at?: string
          id?: string
          photo_paths?: string[]
          replied_at?: string | null
          summary?: string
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
          removal_subscriptions: Json
          status: string
        }
        Insert: {
          checkin_interval_weeks?: number
          client_id: string
          coach_id: string
          created_at?: string
          ends_at?: string | null
          id?: string
          removal_subscriptions?: Json
          status?: string
        }
        Update: {
          checkin_interval_weeks?: number
          client_id?: string
          coach_id?: string
          created_at?: string
          ends_at?: string | null
          id?: string
          removal_subscriptions?: Json
          status?: string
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
      exercise_alternates: {
        Row: {
          alternate_id: string
          exercise_id: string
        }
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
      session_sets: {
        Row: {
          comment: string
          exercise_name: string
          exercise_position: number
          id: string
          reps: number | null
          session_id: string
          set_number: number
          weight: number | null
        }
        Insert: {
          comment?: string
          exercise_name: string
          exercise_position?: number
          id?: string
          reps?: number | null
          session_id: string
          set_number: number
          weight?: number | null
        }
        Update: {
          comment?: string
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
        Insert: {
          cancel_at?: string | null
          cancel_at_period_end?: boolean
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
        Insert: {
          assignment_id?: string | null
          client_comment?: string
          client_id?: string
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
      can_read_exercise_owner: { Args: { _owner: string }; Returns: boolean }
      can_view_template: { Args: { _template: string }; Returns: boolean }
      coach_of: { Args: { _client: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_coach_of: { Args: { _client: string }; Returns: boolean }
      my_link_status: { Args: never; Returns: string }
      save_exercise_alternates: {
        Args: { _alternates: string[]; _exercise: string }
        Returns: undefined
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
