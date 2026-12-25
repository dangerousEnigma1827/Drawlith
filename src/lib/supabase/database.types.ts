
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "assets": {
                  Row: {
                    "created_at": string,"data": NonNullable<Json>,"id": string,"kind": string,"name": string,"owner_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"data": NonNullable<Json>,"id"?: string,"kind": string,"name": string,"owner_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"data"?: NonNullable<Json>,"id"?: string,"kind"?: string,"name"?: string,"owner_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"doc_updates": {
                  Row: {
                    "created_at": string,"data": string,"scene_id": string,"seq": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"data": string,"scene_id": string,"seq": number
                  }
                  Update: {
                    "created_at"?: string,"data"?: string,"scene_id"?: string,"seq"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "doc_updates_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"folders": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"id": string,"name": string,"owner_id": string,"parent_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"name": string,"owner_id"?: string,"parent_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"name"?: string,"owner_id"?: string,"parent_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "folders_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "folders"
      referencedColumns: ["id"]
    }
                  ]
                },"home_views": {
                  Row: {
                    "scene_id": string,"scroll_x": number,"scroll_y": number,"user_id": string,"zoom": number
                  }
                  ComputedFields: never
                  Insert: {
                    "scene_id": string,"scroll_x": number,"scroll_y": number,"user_id"?: string,"zoom": number
                  }
                  Update: {
                    "scene_id"?: string,"scroll_x"?: number,"scroll_y"?: number,"user_id"?: string,"zoom"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "home_views_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"libraries": {
                  Row: {
                    "items": NonNullable<Json>,"owner_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "items"?: NonNullable<Json>,"owner_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "items"?: NonNullable<Json>,"owner_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"scene_elements": {
                  Row: {
                    "data": NonNullable<Json>,"element_id": string,"is_deleted": boolean,"scene_id": string,"seq": number,"version": number,"version_nonce": number
                  }
                  ComputedFields: never
                  Insert: {
                    "data": NonNullable<Json>,"element_id": string,"is_deleted": boolean,"scene_id": string,"seq": number,"version": number,"version_nonce": number
                  }
                  Update: {
                    "data"?: NonNullable<Json>,"element_id"?: string,"is_deleted"?: boolean,"scene_id"?: string,"seq"?: number,"version"?: number,"version_nonce"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "scene_elements_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"scene_members": {
                  Row: {
                    "display_name": string | null,"joined_at": string,"link_id": string,"role": Database["public"]['Enums']["share_role"],"scene_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "display_name"?: string | null,"joined_at"?: string,"link_id": string,"role": Database["public"]['Enums']["share_role"],"scene_id": string,"user_id": string
                  }
                  Update: {
                    "display_name"?: string | null,"joined_at"?: string,"link_id"?: string,"role"?: Database["public"]['Enums']["share_role"],"scene_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "scene_members_link_id_fkey"
      columns: ["link_id"]
isOneToOne: false
      referencedRelation: "share_links"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scene_members_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"scene_snapshots": {
                  Row: {
                    "app_state": NonNullable<Json>,"created_at": string,"created_by": string | null,"doc_updates": Json | null,"element_count": number,"elements": NonNullable<Json>,"id": string,"label": string | null,"scene_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_state"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"doc_updates"?: Json | null,"element_count": number,"elements": NonNullable<Json>,"id"?: string,"label"?: string | null,"scene_id": string
                  }
                  Update: {
                    "app_state"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"doc_updates"?: Json | null,"element_count"?: number,"elements"?: NonNullable<Json>,"id"?: string,"label"?: string | null,"scene_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "scene_snapshots_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"scenes": {
                  Row: {
                    "app_state": NonNullable<Json>,"board_id": string | null,"created_at": string,"deleted_at": string | null,"embedded_in": string | null,"folder_id": string | null,"id": string,"kind": string,"name": string,"owner_id": string,"parent_page_id": string | null,"position": number,"search_text": string,"seq": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_state"?: NonNullable<Json>,"board_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"embedded_in"?: string | null,"folder_id"?: string | null,"id"?: string,"kind"?: string,"name"?: string,"owner_id"?: string,"parent_page_id"?: string | null,"position"?: number,"search_text"?: string,"seq"?: number,"title"?: string,"updated_at"?: string
                  }
                  Update: {
                    "app_state"?: NonNullable<Json>,"board_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"embedded_in"?: string | null,"folder_id"?: string | null,"id"?: string,"kind"?: string,"name"?: string,"owner_id"?: string,"parent_page_id"?: string | null,"position"?: number,"search_text"?: string,"seq"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "scenes_board_id_fkey"
      columns: ["board_id"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scenes_embedded_in_fkey"
      columns: ["embedded_in"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scenes_folder_id_fkey"
      columns: ["folder_id"]
isOneToOne: false
      referencedRelation: "folders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scenes_parent_page_id_fkey"
      columns: ["parent_page_id"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"share_links": {
                  Row: {
                    "created_at": string,"id": string,"role": Database["public"]['Enums']["share_role"],"scene_id": string,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"role": Database["public"]['Enums']["share_role"],"scene_id": string,"token"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["share_role"],"scene_id"?: string,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "share_links_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "scenes"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_copy_doc":
{ Args: { "p_from": string,"p_to": string }; Returns: undefined
                           },
"_copy_elements":
{ Args: { "p_from": string,"p_to": string }; Returns: undefined
                           },
"_storage_used":
{ Args: { "p_owner": string }; Returns: number
                           },
"can_edit_scene":
{ Args: { "p_scene": string }; Returns: boolean
                           },
"can_view_scene":
{ Args: { "p_scene": string }; Returns: boolean
                           },
"clean_app_state":
{ Args: { "p": Json }; Returns: Json
                           },
"compact_doc":
{ Args: { "p_scene": string,"p_state": string,"p_upto": number }; Returns: undefined
                           },
"create_named_version":
{ Args: { "p_label": string,"p_scene": string }; Returns: string
                           },
"create_page":
{ Args: { "p_board": string,"p_embedded_in"?: string,"p_id"?: string,"p_kind": string,"p_parent"?: string,"p_position"?: number,"p_title"?: string }; Returns: string
                           },
"duplicate_scene":
{ Args: { "p_new_id"?: string,"p_scene": string }; Returns: Json
                           },
"folder_subtree":
{ Args: { "p_folder": string }; Returns: string[]
                           },
"is_anonymous":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"limits":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"path_scene_id":
{ Args: { "p_name": string }; Returns: string
                           },
"pull_elements":
{ Args: { "p_id": string,"p_limit"?: number,"p_scene": string,"p_seq": number }; Returns: {
              "data": Json,"seq": number
            }[]
                           },
"push_doc_update":
{ Args: { "p_scene": string,"p_text"?: string,"p_update": string }; Returns: number
                           },
"push_elements":
{ Args: { "p_app_state"?: Json,"p_elements": Json,"p_scene": string }; Returns: Json
                           },
"redeem_share_link":
{ Args: { "p_display_name"?: string,"p_token": string }; Returns: {
              "role": string,"scene_id": string
            }[]
                           },
"restore_items":
{ Args: { "p_folders": (string)[],"p_scenes": (string)[] }; Returns: undefined
                           },
"restore_page":
{ Args: { "p_page": string }; Returns: undefined
                           },
"restore_snapshot":
{ Args: { "p_snapshot": string }; Returns: number
                           },
"scene_role":
{ Args: { "p_scene": string }; Returns: string
                           },
"search_scenes":
{ Args: { "p_query": string }; Returns: {
              "created_at": string,"folder_id": string,"id": string,"name": string,"owner_id": string,"updated_at": string
            }[]
                           },
"snapshot_scene":
{ Args: { "p_label"?: string,"p_scene": string }; Returns: string
                           },
"storage_used_by_me":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"storage_used_by_scene_owner":
{ Args: { "p_scene": string }; Returns: number
                           },
"trash_items":
{ Args: { "p_folders": (string)[],"p_scenes": (string)[] }; Returns: undefined
                           },
"trash_page":
{ Args: { "p_page": string }; Returns: undefined
                           },
"update_page":
{ Args: { "p_move"?: boolean,"p_page": string,"p_parent"?: string,"p_position"?: number,"p_title"?: string }; Returns: undefined
                           }
          }
          Enums: {
            "share_role": "viewer"|"editor"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "share_role": ["viewer", "editor"]
          }
        }
} as const
