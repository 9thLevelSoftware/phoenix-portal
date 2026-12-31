export type Json =
	| string
	| number
	| boolean
	| null
	| { [key: string]: Json | undefined }
	| Json[];

export type Database = {
	public: {
		Tables: {
			challenge_participants: {
				Row: {
					challenge_id: string;
					completed_at: string | null;
					id: string;
					joined_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					challenge_id: string;
					completed_at?: string | null;
					id?: string;
					joined_at?: string;
					user_id: string;
				};
				Update: {
					challenge_id?: string;
					completed_at?: string | null;
					id?: string;
					joined_at?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "challenge_participants_challenge_id_fkey";
						columns: ["challenge_id"];
						isOneToOne: false;
						referencedRelation: "challenges";
						referencedColumns: ["id"];
					},
				];
			};
			challenges: {
				Row: {
					challenge_type: string;
					created_at: string;
					description: string | null;
					difficulty: string;
					end_date: string | null;
					id: string;
					is_active: boolean;
					name: string;
					prize: string | null;
					start_date: string | null;
					target_unit: string | null;
					target_value: number;
				};
				ComputedFields: never;
				Insert: {
					challenge_type: string;
					created_at?: string;
					description?: string | null;
					difficulty?: string;
					end_date?: string | null;
					id?: string;
					is_active?: boolean;
					name: string;
					prize?: string | null;
					start_date?: string | null;
					target_unit?: string | null;
					target_value: number;
				};
				Update: {
					challenge_type?: string;
					created_at?: string;
					description?: string | null;
					difficulty?: string;
					end_date?: string | null;
					id?: string;
					is_active?: boolean;
					name?: string;
					prize?: string | null;
					start_date?: string | null;
					target_unit?: string | null;
					target_value?: number;
				};
				Relationships: [];
			};
			community_benchmarks: {
				Row: {
					id: string;
					metric_key: string | null;
					metric_type: string;
					percentile_values: NonNullable<Json>;
					total_users: number;
					updated_at: string | null;
				};
				ComputedFields: never;
				Insert: {
					id?: string;
					metric_key?: string | null;
					metric_type: string;
					percentile_values?: NonNullable<Json>;
					total_users?: number;
					updated_at?: string | null;
				};
				Update: {
					id?: string;
					metric_key?: string | null;
					metric_type?: string;
					percentile_values?: NonNullable<Json>;
					total_users?: number;
					updated_at?: string | null;
				};
				Relationships: [];
			};
			community_comments: {
				Row: {
					body: string;
					created_at: string;
					deleted_at: string | null;
					id: string;
					item_id: string;
					item_type: string;
					updated_at: string;
					user_id: string | null;
				};
				ComputedFields: never;
				Insert: {
					body: string;
					created_at?: string;
					deleted_at?: string | null;
					id?: string;
					item_id: string;
					item_type: string;
					updated_at?: string;
					user_id?: string | null;
				};
				Update: {
					body?: string;
					created_at?: string;
					deleted_at?: string | null;
					id?: string;
					item_id?: string;
					item_type?: string;
					updated_at?: string;
					user_id?: string | null;
				};
				Relationships: [
					{
						foreignKeyName: "community_comments_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "creator_stats";
						referencedColumns: ["user_id"];
					},
					{
						foreignKeyName: "community_comments_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "community_comments_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "public_profiles";
						referencedColumns: ["id"];
					},
				];
			};
			community_votes: {
				Row: {
					created_at: string;
					id: string;
					item_id: string;
					item_type: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					id?: string;
					item_id: string;
					item_type: string;
					user_id: string;
				};
				Update: {
					created_at?: string;
					id?: string;
					item_id?: string;
					item_type?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			content_reports: {
				Row: {
					category: string;
					content_id: string;
					content_type: string;
					created_at: string;
					description: string | null;
					id: string;
					reporter_id: string;
				};
				ComputedFields: never;
				Insert: {
					category: string;
					content_id: string;
					content_type: string;
					created_at?: string;
					description?: string | null;
					id?: string;
					reporter_id: string;
				};
				Update: {
					category?: string;
					content_id?: string;
					content_type?: string;
					created_at?: string;
					description?: string | null;
					id?: string;
					reporter_id?: string;
				};
				Relationships: [];
			};
			creator_follows: {
				Row: {
					created_at: string;
					followed_id: string;
					follower_id: string;
					id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					followed_id: string;
					follower_id: string;
					id?: string;
				};
				Update: {
					created_at?: string;
					followed_id?: string;
					follower_id?: string;
					id?: string;
				};
				Relationships: [];
			};
			cycle_days: {
				Row: {
					cycle_id: string;
					day_number: number;
					day_type: string;
					eccentric_load_percent: number | null;
					echo_level: string | null;
					id: string;
					notes: string | null;
					rep_modifier: number;
					rest_override: number | null;
					rest_type: string | null;
					routine_id: string | null;
					weight_adjustment: number;
				};
				ComputedFields: never;
				Insert: {
					cycle_id: string;
					day_number: number;
					day_type?: string;
					eccentric_load_percent?: number | null;
					echo_level?: string | null;
					id?: string;
					notes?: string | null;
					rep_modifier?: number;
					rest_override?: number | null;
					rest_type?: string | null;
					routine_id?: string | null;
					weight_adjustment?: number;
				};
				Update: {
					cycle_id?: string;
					day_number?: number;
					day_type?: string;
					eccentric_load_percent?: number | null;
					echo_level?: string | null;
					id?: string;
					notes?: string | null;
					rep_modifier?: number;
					rest_override?: number | null;
					rest_type?: string | null;
					routine_id?: string | null;
					weight_adjustment?: number;
				};
				Relationships: [
					{
						foreignKeyName: "cycle_days_cycle_id_fkey";
						columns: ["cycle_id"];
						isOneToOne: false;
						referencedRelation: "training_cycles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "cycle_days_routine_id_fkey";
						columns: ["routine_id"];
						isOneToOne: false;
						referencedRelation: "routines";
						referencedColumns: ["id"];
					},
				];
			};
			deletion_requests: {
				Row: {
					cancelled_at: string | null;
					claimed_at: string | null;
					executed_at: string | null;
					id: string;
					last_attempt_at: string | null;
					needs_support_reason: string | null;
					previous_cancelled_at: string | null;
					previous_requested_at: string | null;
					requested_at: string;
					rerequest_count: number;
					scheduled_for: string;
					status: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					cancelled_at?: string | null;
					claimed_at?: string | null;
					executed_at?: string | null;
					id?: string;
					last_attempt_at?: string | null;
					needs_support_reason?: string | null;
					previous_cancelled_at?: string | null;
					previous_requested_at?: string | null;
					requested_at?: string;
					rerequest_count?: number;
					scheduled_for?: string;
					status?: string;
					user_id: string;
				};
				Update: {
					cancelled_at?: string | null;
					claimed_at?: string | null;
					executed_at?: string | null;
					id?: string;
					last_attempt_at?: string | null;
					needs_support_reason?: string | null;
					previous_cancelled_at?: string | null;
					previous_requested_at?: string | null;
					requested_at?: string;
					rerequest_count?: number;
					scheduled_for?: string;
					status?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			earned_badges: {
				Row: {
					badge_description: string | null;
					badge_id: string;
					badge_name: string;
					badge_tier: string | null;
					earned_at: string;
					id: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					badge_description?: string | null;
					badge_id: string;
					badge_name: string;
					badge_tier?: string | null;
					earned_at?: string;
					id?: string;
					user_id: string;
				};
				Update: {
					badge_description?: string | null;
					badge_id?: string;
					badge_name?: string;
					badge_tier?: string | null;
					earned_at?: string;
					id?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			exercise_catalog: {
				Row: {
					aliases: string[] | null;
					archived: boolean;
					created_at: string;
					default_cable_config: string;
					description: string | null;
					display_name: string;
					equipment: string[];
					grip: string | null;
					grip_width: string | null;
					id: string;
					is_custom: boolean;
					license: string | null;
					license_author: string | null;
					license_url: string | null;
					min_rep_range: number | null;
					movement: string | null;
					muscle_group: string;
					muscle_groups: string[];
					muscles: string[] | null;
					name: string;
					popularity: number;
					sidedness: string | null;
					source: string | null;
					source_id: string | null;
					sync_updated_at: string;
					thumbnail_url: string | null;
					updated_at: string;
					user_id: string | null;
				};
				ComputedFields: never;
				Insert: {
					aliases?: string[] | null;
					archived?: boolean;
					created_at?: string;
					default_cable_config?: string;
					description?: string | null;
					display_name: string;
					equipment?: string[];
					grip?: string | null;
					grip_width?: string | null;
					id: string;
					is_custom?: boolean;
					license?: string | null;
					license_author?: string | null;
					license_url?: string | null;
					min_rep_range?: number | null;
					movement?: string | null;
					muscle_group: string;
					muscle_groups?: string[];
					muscles?: string[] | null;
					name: string;
					popularity?: number;
					sidedness?: string | null;
					source?: string | null;
					source_id?: string | null;
					sync_updated_at?: string;
					thumbnail_url?: string | null;
					updated_at?: string;
					user_id?: string | null;
				};
				Update: {
					aliases?: string[] | null;
					archived?: boolean;
					created_at?: string;
					default_cable_config?: string;
					description?: string | null;
					display_name?: string;
					equipment?: string[];
					grip?: string | null;
					grip_width?: string | null;
					id?: string;
					is_custom?: boolean;
					license?: string | null;
					license_author?: string | null;
					license_url?: string | null;
					min_rep_range?: number | null;
					movement?: string | null;
					muscle_group?: string;
					muscle_groups?: string[];
					muscles?: string[] | null;
					name?: string;
					popularity?: number;
					sidedness?: string | null;
					source?: string | null;
					source_id?: string | null;
					sync_updated_at?: string;
					thumbnail_url?: string | null;
					updated_at?: string;
					user_id?: string | null;
				};
				Relationships: [];
			};
			exercise_progress: {
				Row: {
					estimated_1rm_kg: number;
					exercise_id: string | null;
					exercise_name: string;
					id: string;
					local_profile_id: string | null;
					max_reps: number;
					max_weight_kg: number;
					recorded_at: string;
					session_id: string;
					set_count: number;
					total_volume_kg: number;
					user_id: string;
					velocity_estimated_1rm_kg: number | null;
				};
				ComputedFields: never;
				Insert: {
					estimated_1rm_kg?: number;
					exercise_id?: string | null;
					exercise_name: string;
					id?: string;
					local_profile_id?: string | null;
					max_reps?: number;
					max_weight_kg?: number;
					recorded_at?: string;
					session_id: string;
					set_count?: number;
					total_volume_kg?: number;
					user_id: string;
					velocity_estimated_1rm_kg?: number | null;
				};
				Update: {
					estimated_1rm_kg?: number;
					exercise_id?: string | null;
					exercise_name?: string;
					id?: string;
					local_profile_id?: string | null;
					max_reps?: number;
					max_weight_kg?: number;
					recorded_at?: string;
					session_id?: string;
					set_count?: number;
					total_volume_kg?: number;
					user_id?: string;
					velocity_estimated_1rm_kg?: number | null;
				};
				Relationships: [
					{
						foreignKeyName: "exercise_progress_exercise_id_fkey";
						columns: ["exercise_id"];
						isOneToOne: false;
						referencedRelation: "exercise_catalog";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "exercise_progress_session_id_fkey";
						columns: ["session_id"];
						isOneToOne: false;
						referencedRelation: "workout_sessions";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "fk_exercise_progress_profile";
						columns: ["user_id", "local_profile_id"];
						isOneToOne: false;
						referencedRelation: "local_profiles";
						referencedColumns: ["user_id", "id"];
					},
				];
			};
			exercise_signatures: {
				Row: {
					cable_config: string | null;
					confidence: number | null;
					created_at: string | null;
					duration_ms: number | null;
					exercise_id: string;
					id: string;
					rom_mm: number | null;
					sample_count: number | null;
					symmetry_ratio: number | null;
					updated_at: string | null;
					user_id: string;
					velocity_profile: string | null;
				};
				ComputedFields: never;
				Insert: {
					cable_config?: string | null;
					confidence?: number | null;
					created_at?: string | null;
					duration_ms?: number | null;
					exercise_id: string;
					id?: string;
					rom_mm?: number | null;
					sample_count?: number | null;
					symmetry_ratio?: number | null;
					updated_at?: string | null;
					user_id: string;
					velocity_profile?: string | null;
				};
				Update: {
					cable_config?: string | null;
					confidence?: number | null;
					created_at?: string | null;
					duration_ms?: number | null;
					exercise_id?: string;
					id?: string;
					rom_mm?: number | null;
					sample_count?: number | null;
					symmetry_ratio?: number | null;
					updated_at?: string | null;
					user_id?: string;
					velocity_profile?: string | null;
				};
				Relationships: [];
			};
			exercises: {
				Row: {
					cable_count: number | null;
					exercise_id: string | null;
					id: string;
					muscle_group: string;
					name: string;
					order_index: number;
					session_id: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					cable_count?: number | null;
					exercise_id?: string | null;
					id?: string;
					muscle_group?: string;
					name: string;
					order_index?: number;
					session_id: string;
					user_id: string;
				};
				Update: {
					cable_count?: number | null;
					exercise_id?: string | null;
					id?: string;
					muscle_group?: string;
					name?: string;
					order_index?: number;
					session_id?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "exercises_exercise_id_fkey";
						columns: ["exercise_id"];
						isOneToOne: false;
						referencedRelation: "exercise_catalog";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "exercises_session_id_fkey";
						columns: ["session_id"];
						isOneToOne: false;
						referencedRelation: "workout_sessions";
						referencedColumns: ["id"];
					},
				];
			};
			external_activities: {
				Row: {
					activity_type: string | null;
					avg_heart_rate: number | null;
					calories: number | null;
					distance_meters: number | null;
					duration_seconds: number | null;
					elevation_gain_meters: number | null;
					external_id: string;
					id: string;
					max_heart_rate: number | null;
					name: string;
					provider: string;
					raw_data: Json | null;
					started_at: string;
					synced_at: string | null;
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					activity_type?: string | null;
					avg_heart_rate?: number | null;
					calories?: number | null;
					distance_meters?: number | null;
					duration_seconds?: number | null;
					elevation_gain_meters?: number | null;
					external_id: string;
					id?: string;
					max_heart_rate?: number | null;
					name: string;
					provider: string;
					raw_data?: Json | null;
					started_at: string;
					synced_at?: string | null;
					updated_at?: string;
					user_id: string;
				};
				Update: {
					activity_type?: string | null;
					avg_heart_rate?: number | null;
					calories?: number | null;
					distance_meters?: number | null;
					duration_seconds?: number | null;
					elevation_gain_meters?: number | null;
					external_id?: string;
					id?: string;
					max_heart_rate?: number | null;
					name?: string;
					provider?: string;
					raw_data?: Json | null;
					started_at?: string;
					synced_at?: string | null;
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			gamification_stats: {
				Row: {
					best_streak: number;
					current_streak: number;
					device_current_streak: number | null;
					device_longest_streak: number | null;
					device_total_reps: number | null;
					device_total_time_seconds: number | null;
					device_total_volume_kg: number | null;
					device_total_workouts: number | null;
					id: string;
					last_workout_at: string | null;
					longest_streak: number;
					pr_count: number;
					total_reps: number;
					total_time_seconds: number;
					total_volume_kg: number;
					total_workouts: number;
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					best_streak?: number;
					current_streak?: number;
					device_current_streak?: number | null;
					device_longest_streak?: number | null;
					device_total_reps?: number | null;
					device_total_time_seconds?: number | null;
					device_total_volume_kg?: number | null;
					device_total_workouts?: number | null;
					id?: string;
					last_workout_at?: string | null;
					longest_streak?: number;
					pr_count?: number;
					total_reps?: number;
					total_time_seconds?: number;
					total_volume_kg?: number;
					total_workouts?: number;
					updated_at?: string;
					user_id: string;
				};
				Update: {
					best_streak?: number;
					current_streak?: number;
					device_current_streak?: number | null;
					device_longest_streak?: number | null;
					device_total_reps?: number | null;
					device_total_time_seconds?: number | null;
					device_total_volume_kg?: number | null;
					device_total_workouts?: number | null;
					id?: string;
					last_workout_at?: string | null;
					longest_streak?: number;
					pr_count?: number;
					total_reps?: number;
					total_time_seconds?: number;
					total_volume_kg?: number;
					total_workouts?: number;
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			goal_snapshots: {
				Row: {
					current_value: number;
					goal_id: string;
					id: string;
					predicted_completion: string | null;
					progress_pct: number;
					snapshotted_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					current_value?: number;
					goal_id: string;
					id?: string;
					predicted_completion?: string | null;
					progress_pct?: number;
					snapshotted_at?: string;
					user_id: string;
				};
				Update: {
					current_value?: number;
					goal_id?: string;
					id?: string;
					predicted_completion?: string | null;
					progress_pct?: number;
					snapshotted_at?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "goal_snapshots_goal_id_fkey";
						columns: ["goal_id"];
						isOneToOne: false;
						referencedRelation: "user_goals";
						referencedColumns: ["id"];
					},
				];
			};
			hevy_exercise_map: {
				Row: {
					created_at: string;
					hevy_template_id: string;
					hevy_user_id: string;
					phoenix_key: string;
					source: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					hevy_template_id: string;
					hevy_user_id: string;
					phoenix_key: string;
					source?: string;
					user_id: string;
				};
				Update: {
					created_at?: string;
					hevy_template_id?: string;
					hevy_user_id?: string;
					phoenix_key?: string;
					source?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			hevy_export_settings: {
				Row: {
					created_at: string;
					enabled: boolean;
					enabled_at: string | null;
					hevy_user_id: string | null;
					is_private: boolean;
					lease_expires_at: string | null;
					lease_owner: string | null;
					local_profile_id: string;
					paused_reason: string | null;
					updated_at: string;
					user_id: string;
					visible_to_followers: boolean;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					enabled?: boolean;
					enabled_at?: string | null;
					hevy_user_id?: string | null;
					is_private?: boolean;
					lease_expires_at?: string | null;
					lease_owner?: string | null;
					local_profile_id?: string;
					paused_reason?: string | null;
					updated_at?: string;
					user_id: string;
					visible_to_followers?: boolean;
				};
				Update: {
					created_at?: string;
					enabled?: boolean;
					enabled_at?: string | null;
					hevy_user_id?: string | null;
					is_private?: boolean;
					lease_expires_at?: string | null;
					lease_owner?: string | null;
					local_profile_id?: string;
					paused_reason?: string | null;
					updated_at?: string;
					user_id?: string;
					visible_to_followers?: boolean;
				};
				Relationships: [];
			};
			hevy_exports: {
				Row: {
					attempt_count: number;
					claimed_at: string | null;
					created_at: string;
					export_ref: string;
					first_post_at: string | null;
					hevy_user_id: string | null;
					hevy_workout_id: string | null;
					id: string;
					last_error_code: string | null;
					next_attempt_at: string;
					sent_at: string | null;
					session_id: string;
					status: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					attempt_count?: number;
					claimed_at?: string | null;
					created_at?: string;
					export_ref?: string;
					first_post_at?: string | null;
					hevy_user_id?: string | null;
					hevy_workout_id?: string | null;
					id?: string;
					last_error_code?: string | null;
					next_attempt_at?: string;
					sent_at?: string | null;
					session_id: string;
					status?: string;
					user_id: string;
				};
				Update: {
					attempt_count?: number;
					claimed_at?: string | null;
					created_at?: string;
					export_ref?: string;
					first_post_at?: string | null;
					hevy_user_id?: string | null;
					hevy_workout_id?: string | null;
					id?: string;
					last_error_code?: string | null;
					next_attempt_at?: string;
					sent_at?: string | null;
					session_id?: string;
					status?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			leaderboard_events: {
				Row: {
					created_at: string | null;
					description: string | null;
					end_date: string;
					id: string;
					is_active: boolean | null;
					metric: string;
					metric_label: string;
					name: string;
					prize_description: string | null;
					start_date: string;
					updated_at: string | null;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string | null;
					description?: string | null;
					end_date: string;
					id?: string;
					is_active?: boolean | null;
					metric: string;
					metric_label: string;
					name: string;
					prize_description?: string | null;
					start_date: string;
					updated_at?: string | null;
				};
				Update: {
					created_at?: string | null;
					description?: string | null;
					end_date?: string;
					id?: string;
					is_active?: boolean | null;
					metric?: string;
					metric_label?: string;
					name?: string;
					prize_description?: string | null;
					start_date?: string;
					updated_at?: string | null;
				};
				Relationships: [];
			};
			leaderboard_snapshots: {
				Row: {
					computed_at: string;
					metric: string;
					period: string;
					rank: number;
					user_id: string;
					value: number;
				};
				ComputedFields: never;
				Insert: {
					computed_at?: string;
					metric: string;
					period: string;
					rank: number;
					user_id: string;
					value?: number;
				};
				Update: {
					computed_at?: string;
					metric?: string;
					period?: string;
					rank?: number;
					user_id?: string;
					value?: number;
				};
				Relationships: [
					{
						foreignKeyName: "leaderboard_snapshots_user_id_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "creator_stats";
						referencedColumns: ["user_id"];
					},
					{
						foreignKeyName: "leaderboard_snapshots_user_id_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "leaderboard_snapshots_user_id_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "public_profiles";
						referencedColumns: ["id"];
					},
				];
			};
			local_profile_preferences: {
				Row: {
					body_weight_kg: number;
					core_revision: number;
					core_updated_at: string;
					custom_equipment: NonNullable<Json>;
					custom_equipment_revision: number;
					custom_equipment_updated_at: string;
					equipment_rack: NonNullable<Json>;
					led_color_scheme_id: number;
					led_preferences: NonNullable<Json>;
					led_revision: number;
					led_updated_at: string;
					local_profile_id: string;
					rack_revision: number;
					rack_updated_at: string;
					schema_version: number;
					updated_at: string | null;
					user_id: string;
					vbt_enabled: boolean;
					vbt_preferences: NonNullable<Json>;
					vbt_revision: number;
					vbt_updated_at: string;
					weight_increment: number;
					weight_unit: string;
					workout_preferences: NonNullable<Json>;
					workout_revision: number;
					workout_updated_at: string;
				};
				ComputedFields: never;
				Insert: {
					body_weight_kg?: number;
					core_revision?: number;
					core_updated_at?: string;
					custom_equipment?: NonNullable<Json>;
					custom_equipment_revision?: number;
					custom_equipment_updated_at?: string;
					equipment_rack?: NonNullable<Json>;
					led_color_scheme_id?: number;
					led_preferences?: NonNullable<Json>;
					led_revision?: number;
					led_updated_at?: string;
					local_profile_id: string;
					rack_revision?: number;
					rack_updated_at?: string;
					schema_version?: number;
					updated_at?: never;
					user_id: string;
					vbt_enabled?: boolean;
					vbt_preferences?: NonNullable<Json>;
					vbt_revision?: number;
					vbt_updated_at?: string;
					weight_increment?: number;
					weight_unit?: string;
					workout_preferences?: NonNullable<Json>;
					workout_revision?: number;
					workout_updated_at?: string;
				};
				Update: {
					body_weight_kg?: number;
					core_revision?: number;
					core_updated_at?: string;
					custom_equipment?: NonNullable<Json>;
					custom_equipment_revision?: number;
					custom_equipment_updated_at?: string;
					equipment_rack?: NonNullable<Json>;
					led_color_scheme_id?: number;
					led_preferences?: NonNullable<Json>;
					led_revision?: number;
					led_updated_at?: string;
					local_profile_id?: string;
					rack_revision?: number;
					rack_updated_at?: string;
					schema_version?: number;
					updated_at?: never;
					user_id?: string;
					vbt_enabled?: boolean;
					vbt_preferences?: NonNullable<Json>;
					vbt_revision?: number;
					vbt_updated_at?: string;
					weight_increment?: number;
					weight_unit?: string;
					workout_preferences?: NonNullable<Json>;
					workout_revision?: number;
					workout_updated_at?: string;
				};
				Relationships: [
					{
						foreignKeyName: "local_profile_preferences_parent_fkey";
						columns: ["user_id", "local_profile_id"];
						isOneToOne: true;
						referencedRelation: "local_profiles";
						referencedColumns: ["user_id", "id"];
					},
				];
			};
			local_profiles: {
				Row: {
					color_index: number;
					created_at: string;
					device_id: string | null;
					id: string;
					name: string;
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					color_index?: number;
					created_at?: string;
					device_id?: string | null;
					id: string;
					name: string;
					updated_at?: string;
					user_id: string;
				};
				Update: {
					color_index?: number;
					created_at?: string;
					device_id?: string | null;
					id?: string;
					name?: string;
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			oauth_states: {
				Row: {
					created_at: string | null;
					expires_at: string;
					id: string;
					provider: string;
					state_token: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string | null;
					expires_at: string;
					id?: string;
					provider: string;
					state_token: string;
					user_id: string;
				};
				Update: {
					created_at?: string | null;
					expires_at?: string;
					id?: string;
					provider?: string;
					state_token?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			oauth_tokens: {
				Row: {
					access_token: string | null;
					api_key: string | null;
					created_at: string | null;
					id: string;
					provider: string;
					refresh_token: string | null;
					token_expires_at: string | null;
					updated_at: string | null;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					access_token?: string | null;
					api_key?: string | null;
					created_at?: string | null;
					id?: string;
					provider: string;
					refresh_token?: string | null;
					token_expires_at?: string | null;
					updated_at?: string | null;
					user_id: string;
				};
				Update: {
					access_token?: string | null;
					api_key?: string | null;
					created_at?: string | null;
					id?: string;
					provider?: string;
					refresh_token?: string | null;
					token_expires_at?: string | null;
					updated_at?: string | null;
					user_id?: string;
				};
				Relationships: [];
			};
			overload_suggestions: {
				Row: {
					confidence: number;
					created_at: string;
					current_value: number;
					exercise_id: string | null;
					exercise_name: string;
					expires_at: string;
					id: string;
					rationale: string;
					suggested_value: number;
					suggestion_type: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					confidence: number;
					created_at?: string;
					current_value: number;
					exercise_id?: string | null;
					exercise_name: string;
					expires_at?: string;
					id?: string;
					rationale: string;
					suggested_value: number;
					suggestion_type: string;
					user_id: string;
				};
				Update: {
					confidence?: number;
					created_at?: string;
					current_value?: number;
					exercise_id?: string | null;
					exercise_name?: string;
					expires_at?: string;
					id?: string;
					rationale?: string;
					suggested_value?: number;
					suggestion_type?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "overload_suggestions_exercise_id_fkey";
						columns: ["exercise_id"];
						isOneToOne: false;
						referencedRelation: "exercise_catalog";
						referencedColumns: ["id"];
					},
				];
			};
			paddle_checkout_authorizations: {
				Row: {
					created_at: string;
					customer_id: string | null;
					environment: string;
					expires_at: string;
					nonce: string;
					price_id: string;
					state: string;
					subscription_id: string | null;
					transaction_id: string | null;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					customer_id?: string | null;
					environment: string;
					expires_at: string;
					nonce: string;
					price_id: string;
					state?: string;
					subscription_id?: string | null;
					transaction_id?: string | null;
					user_id: string;
				};
				Update: {
					created_at?: string;
					customer_id?: string | null;
					environment?: string;
					expires_at?: string;
					nonce?: string;
					price_id?: string;
					state?: string;
					subscription_id?: string | null;
					transaction_id?: string | null;
					user_id?: string;
				};
				Relationships: [];
			};
			paddle_webhook_events: {
				Row: {
					environment: string | null;
					event_id: string | null;
					event_occurred_at: string | null;
					event_type: string | null;
					id: string;
					notification_id: string | null;
					paddle_customer_id: string | null;
					paddle_subscription_id: string | null;
					payload: NonNullable<Json>;
					received_at: string;
					user_id: string | null;
				};
				ComputedFields: never;
				Insert: {
					environment?: string | null;
					event_id?: string | null;
					event_occurred_at?: string | null;
					event_type?: string | null;
					id?: string;
					notification_id?: string | null;
					paddle_customer_id?: string | null;
					paddle_subscription_id?: string | null;
					payload: NonNullable<Json>;
					received_at?: string;
					user_id?: string | null;
				};
				Update: {
					environment?: string | null;
					event_id?: string | null;
					event_occurred_at?: string | null;
					event_type?: string | null;
					id?: string;
					notification_id?: string | null;
					paddle_customer_id?: string | null;
					paddle_subscription_id?: string | null;
					payload?: NonNullable<Json>;
					received_at?: string;
					user_id?: string | null;
				};
				Relationships: [];
			};
			personal_records: {
				Row: {
					achieved_at: string;
					deleted_at: string | null;
					exercise_id: string | null;
					exercise_name: string;
					id: string;
					local_profile_id: string | null;
					muscle_group: string;
					previous_value: number | null;
					record_type: string;
					reps: number | null;
					session_id: string | null;
					source: string | null;
					unit: string;
					updated_at: string;
					user_id: string;
					value: number;
					weight_kg: number | null;
					workout_mode: string | null;
					workout_phase: string | null;
				};
				ComputedFields: never;
				Insert: {
					achieved_at?: string;
					deleted_at?: string | null;
					exercise_id?: string | null;
					exercise_name: string;
					id?: string;
					local_profile_id?: string | null;
					muscle_group?: string;
					previous_value?: number | null;
					record_type?: string;
					reps?: number | null;
					session_id?: string | null;
					source?: string | null;
					unit?: string;
					updated_at?: string;
					user_id: string;
					value: number;
					weight_kg?: number | null;
					workout_mode?: string | null;
					workout_phase?: string | null;
				};
				Update: {
					achieved_at?: string;
					deleted_at?: string | null;
					exercise_id?: string | null;
					exercise_name?: string;
					id?: string;
					local_profile_id?: string | null;
					muscle_group?: string;
					previous_value?: number | null;
					record_type?: string;
					reps?: number | null;
					session_id?: string | null;
					source?: string | null;
					unit?: string;
					updated_at?: string;
					user_id?: string;
					value?: number;
					weight_kg?: number | null;
					workout_mode?: string | null;
					workout_phase?: string | null;
				};
				Relationships: [
					{
						foreignKeyName: "fk_personal_records_profile";
						columns: ["user_id", "local_profile_id"];
						isOneToOne: false;
						referencedRelation: "local_profiles";
						referencedColumns: ["user_id", "id"];
					},
					{
						foreignKeyName: "personal_records_exercise_id_fkey";
						columns: ["exercise_id"];
						isOneToOne: false;
						referencedRelation: "exercise_catalog";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "personal_records_session_id_fkey";
						columns: ["session_id"];
						isOneToOne: false;
						referencedRelation: "workout_sessions";
						referencedColumns: ["id"];
					},
				];
			};
			profile_ownership_claims: {
				Row: {
					claimed_at: string;
					entity_id: string;
					entity_type: string;
					mutation_id: string;
					target_profile_id: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					claimed_at?: string;
					entity_id: string;
					entity_type: string;
					mutation_id: string;
					target_profile_id: string;
					user_id: string;
				};
				Update: {
					claimed_at?: string;
					entity_id?: string;
					entity_type?: string;
					mutation_id?: string;
					target_profile_id?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			profile_ownership_events: {
				Row: {
					cycle_ids: string[];
					mutation_id: string;
					personal_record_ids: string[];
					routine_ids: string[];
					source_profile_id: string | null;
					target_profile_color_index: number;
					target_profile_id: string;
					target_profile_name: string;
					transferred_at: string;
					user_id: string;
					workout_session_ids: string[];
				};
				ComputedFields: never;
				Insert: {
					cycle_ids?: string[];
					mutation_id: string;
					personal_record_ids?: string[];
					routine_ids?: string[];
					source_profile_id?: string | null;
					target_profile_color_index: number;
					target_profile_id: string;
					target_profile_name: string;
					transferred_at: string;
					user_id: string;
					workout_session_ids?: string[];
				};
				Update: {
					cycle_ids?: string[];
					mutation_id?: string;
					personal_record_ids?: string[];
					routine_ids?: string[];
					source_profile_id?: string | null;
					target_profile_color_index?: number;
					target_profile_id?: string;
					target_profile_name?: string;
					transferred_at?: string;
					user_id?: string;
					workout_session_ids?: string[];
				};
				Relationships: [
					{
						foreignKeyName: "profile_ownership_events_mutation_id_fkey";
						columns: ["mutation_id"];
						isOneToOne: true;
						referencedRelation: "profile_ownership_transfers";
						referencedColumns: ["mutation_id"];
					},
				];
			};
			profile_ownership_transfers: {
				Row: {
					cycle_ids: string[];
					mutation_id: string;
					personal_record_ids: string[];
					request_hash: string;
					routine_ids: string[];
					source_profile_id: string | null;
					target_profile_id: string;
					transferred_at: string;
					user_id: string;
					workout_session_ids: string[];
				};
				ComputedFields: never;
				Insert: {
					cycle_ids?: string[];
					mutation_id: string;
					personal_record_ids?: string[];
					request_hash: string;
					routine_ids?: string[];
					source_profile_id?: string | null;
					target_profile_id: string;
					transferred_at?: string;
					user_id: string;
					workout_session_ids?: string[];
				};
				Update: {
					cycle_ids?: string[];
					mutation_id?: string;
					personal_record_ids?: string[];
					request_hash?: string;
					routine_ids?: string[];
					source_profile_id?: string | null;
					target_profile_id?: string;
					transferred_at?: string;
					user_id?: string;
					workout_session_ids?: string[];
				};
				Relationships: [];
			};
			profiles: {
				Row: {
					avatar_url: string | null;
					challenge_updates: boolean;
					created_at: string | null;
					digest_frequency: string | null;
					digest_last_sent_at: string | null;
					display_name: string | null;
					email_digests: boolean;
					feature_flags: Json | null;
					id: string;
					leaderboard_participation: boolean;
					profile_visible: boolean;
					push_notifications: boolean;
					streak_reminders: boolean;
					stripe_customer_id: string | null;
					updated_at: string | null;
					user_id: string | null;
					weight_unit: string;
				};
				ComputedFields: never;
				Insert: {
					avatar_url?: string | null;
					challenge_updates?: boolean;
					created_at?: string | null;
					digest_frequency?: string | null;
					digest_last_sent_at?: string | null;
					display_name?: string | null;
					email_digests?: boolean;
					feature_flags?: Json | null;
					id: string;
					leaderboard_participation?: boolean;
					profile_visible?: boolean;
					push_notifications?: boolean;
					streak_reminders?: boolean;
					stripe_customer_id?: string | null;
					updated_at?: string | null;
					user_id?: never;
					weight_unit?: string;
				};
				Update: {
					avatar_url?: string | null;
					challenge_updates?: boolean;
					created_at?: string | null;
					digest_frequency?: string | null;
					digest_last_sent_at?: string | null;
					display_name?: string | null;
					email_digests?: boolean;
					feature_flags?: Json | null;
					id?: string;
					leaderboard_participation?: boolean;
					profile_visible?: boolean;
					push_notifications?: boolean;
					streak_reminders?: boolean;
					stripe_customer_id?: string | null;
					updated_at?: string | null;
					user_id?: never;
					weight_unit?: string;
				};
				Relationships: [];
			};
			rate_limit_tracking: {
				Row: {
					id: string;
					key: string | null;
					last_request_at: string | null;
					last_reset_at: string | null;
					provider: string;
					requests_this_window: number | null;
					user_id: string | null;
					window_started_at: string | null;
				};
				ComputedFields: never;
				Insert: {
					id?: string;
					key?: string | null;
					last_request_at?: string | null;
					last_reset_at?: string | null;
					provider: string;
					requests_this_window?: number | null;
					user_id?: string | null;
					window_started_at?: string | null;
				};
				Update: {
					id?: string;
					key?: string | null;
					last_request_at?: string | null;
					last_reset_at?: string | null;
					provider?: string;
					requests_this_window?: number | null;
					user_id?: string | null;
					window_started_at?: string | null;
				};
				Relationships: [];
			};
			rep_summaries: {
				Row: {
					asymmetry_pct: number | null;
					id: string;
					left_force_avg: number | null;
					mean_force_n: number | null;
					mean_velocity_mps: number | null;
					metric_unit_version: number | null;
					peak_force_n: number | null;
					peak_power_watts: number | null;
					peak_velocity_mps: number | null;
					power_method: string;
					power_watts: number | null;
					rep_number: number;
					right_force_avg: number | null;
					rom_mm: number | null;
					set_id: string;
					tut_ms: number | null;
					user_id: string;
					vbt_zone: string | null;
				};
				ComputedFields: never;
				Insert: {
					asymmetry_pct?: number | null;
					id?: string;
					left_force_avg?: number | null;
					mean_force_n?: number | null;
					mean_velocity_mps?: number | null;
					metric_unit_version?: number | null;
					peak_force_n?: number | null;
					peak_power_watts?: number | null;
					peak_velocity_mps?: number | null;
					power_method?: string;
					power_watts?: number | null;
					rep_number: number;
					right_force_avg?: number | null;
					rom_mm?: number | null;
					set_id: string;
					tut_ms?: number | null;
					user_id: string;
					vbt_zone?: string | null;
				};
				Update: {
					asymmetry_pct?: number | null;
					id?: string;
					left_force_avg?: number | null;
					mean_force_n?: number | null;
					mean_velocity_mps?: number | null;
					metric_unit_version?: number | null;
					peak_force_n?: number | null;
					peak_power_watts?: number | null;
					peak_velocity_mps?: number | null;
					power_method?: string;
					power_watts?: number | null;
					rep_number?: number;
					right_force_avg?: number | null;
					rom_mm?: number | null;
					set_id?: string;
					tut_ms?: number | null;
					user_id?: string;
					vbt_zone?: string | null;
				};
				Relationships: [
					{
						foreignKeyName: "rep_summaries_set_id_fkey";
						columns: ["set_id"];
						isOneToOne: false;
						referencedRelation: "sets";
						referencedColumns: ["id"];
					},
				];
			};
			rep_telemetry_legacy: {
				Row: {
					cable: string | null;
					force_n: number | null;
					id: string;
					position_mm: number | null;
					set_id: string;
					timestamp_ms: number;
					user_id: string;
					velocity_mps: number | null;
				};
				ComputedFields: never;
				Insert: {
					cable?: string | null;
					force_n?: number | null;
					id?: string;
					position_mm?: number | null;
					set_id: string;
					timestamp_ms: number;
					user_id: string;
					velocity_mps?: number | null;
				};
				Update: {
					cable?: string | null;
					force_n?: number | null;
					id?: string;
					position_mm?: number | null;
					set_id?: string;
					timestamp_ms?: number;
					user_id?: string;
					velocity_mps?: number | null;
				};
				Relationships: [
					{
						foreignKeyName: "rep_telemetry_set_id_fkey";
						columns: ["set_id"];
						isOneToOne: false;
						referencedRelation: "sets";
						referencedColumns: ["id"];
					},
				];
			};
			routine_exercises: {
				Row: {
					created_at: string;
					drop_set_enabled: boolean;
					drop_set_min_weight_kg: number | null;
					duration_seconds: number | null;
					eccentric_load: string | null;
					echo_level: string | null;
					exercise_id: string | null;
					id: string;
					is_amrap: boolean | null;
					is_bodyweight: boolean;
					mode: string;
					muscle_group: string;
					name: string;
					order_index: number;
					per_set_echo_levels: Json | null;
					per_set_reps: Json | null;
					per_set_rest: Json | null;
					per_set_weights: Json | null;
					pr_percentage: number | null;
					rack_behavior_overrides: Json | null;
					rep_count_timing: string | null;
					reps: number;
					rest_seconds: number;
					routine_id: string;
					sets: number;
					stall_detection: boolean | null;
					stop_at_position: string | null;
					superset_color: string | null;
					superset_id: string | null;
					superset_order: number | null;
					warmup_sets: string | null;
					weight: number;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					drop_set_enabled?: boolean;
					drop_set_min_weight_kg?: number | null;
					duration_seconds?: number | null;
					eccentric_load?: string | null;
					echo_level?: string | null;
					exercise_id?: string | null;
					id?: string;
					is_amrap?: boolean | null;
					is_bodyweight?: boolean;
					mode?: string;
					muscle_group?: string;
					name: string;
					order_index?: number;
					per_set_echo_levels?: Json | null;
					per_set_reps?: Json | null;
					per_set_rest?: Json | null;
					per_set_weights?: Json | null;
					pr_percentage?: number | null;
					rack_behavior_overrides?: Json | null;
					rep_count_timing?: string | null;
					reps?: number;
					rest_seconds?: number;
					routine_id: string;
					sets?: number;
					stall_detection?: boolean | null;
					stop_at_position?: string | null;
					superset_color?: string | null;
					superset_id?: string | null;
					superset_order?: number | null;
					warmup_sets?: string | null;
					weight?: number;
				};
				Update: {
					created_at?: string;
					drop_set_enabled?: boolean;
					drop_set_min_weight_kg?: number | null;
					duration_seconds?: number | null;
					eccentric_load?: string | null;
					echo_level?: string | null;
					exercise_id?: string | null;
					id?: string;
					is_amrap?: boolean | null;
					is_bodyweight?: boolean;
					mode?: string;
					muscle_group?: string;
					name?: string;
					order_index?: number;
					per_set_echo_levels?: Json | null;
					per_set_reps?: Json | null;
					per_set_rest?: Json | null;
					per_set_weights?: Json | null;
					pr_percentage?: number | null;
					rack_behavior_overrides?: Json | null;
					rep_count_timing?: string | null;
					reps?: number;
					rest_seconds?: number;
					routine_id?: string;
					sets?: number;
					stall_detection?: boolean | null;
					stop_at_position?: string | null;
					superset_color?: string | null;
					superset_id?: string | null;
					superset_order?: number | null;
					warmup_sets?: string | null;
					weight?: number;
				};
				Relationships: [
					{
						foreignKeyName: "routine_exercises_exercise_id_fkey";
						columns: ["exercise_id"];
						isOneToOne: false;
						referencedRelation: "exercise_catalog";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "routine_exercises_routine_id_fkey";
						columns: ["routine_id"];
						isOneToOne: false;
						referencedRelation: "routines";
						referencedColumns: ["id"];
					},
				];
			};
			routines: {
				Row: {
					client_updated_at: string | null;
					created_at: string;
					description: string;
					estimated_duration: number;
					exercise_count: number;
					id: string;
					is_favorite: boolean;
					last_used_at: string | null;
					local_profile_id: string | null;
					name: string;
					tags: string[] | null;
					times_completed: number;
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					client_updated_at?: string | null;
					created_at?: string;
					description?: string;
					estimated_duration?: number;
					exercise_count?: number;
					id?: string;
					is_favorite?: boolean;
					last_used_at?: string | null;
					local_profile_id?: string | null;
					name: string;
					tags?: string[] | null;
					times_completed?: number;
					updated_at?: string;
					user_id: string;
				};
				Update: {
					client_updated_at?: string | null;
					created_at?: string;
					description?: string;
					estimated_duration?: number;
					exercise_count?: number;
					id?: string;
					is_favorite?: boolean;
					last_used_at?: string | null;
					local_profile_id?: string | null;
					name?: string;
					tags?: string[] | null;
					times_completed?: number;
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "fk_routines_profile";
						columns: ["user_id", "local_profile_id"];
						isOneToOne: false;
						referencedRelation: "local_profiles";
						referencedColumns: ["user_id", "id"];
					},
				];
			};
			rpg_attributes: {
				Row: {
					character_class: string | null;
					consistency: number;
					experience_points: number;
					id: string;
					last_workout_at: string | null;
					level: number;
					mastery: number;
					power: number;
					stamina: number;
					strength: number;
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					character_class?: string | null;
					consistency?: number;
					experience_points?: number;
					id?: string;
					last_workout_at?: string | null;
					level?: number;
					mastery?: number;
					power?: number;
					stamina?: number;
					strength?: number;
					updated_at?: string;
					user_id: string;
				};
				Update: {
					character_class?: string | null;
					consistency?: number;
					experience_points?: number;
					id?: string;
					last_workout_at?: string | null;
					level?: number;
					mastery?: number;
					power?: number;
					stamina?: number;
					strength?: number;
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			saved_community_items: {
				Row: {
					id: string;
					imported_cycle_id: string | null;
					imported_routine_id: string | null;
					item_type: string;
					saved_at: string;
					shared_item_id: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					id?: string;
					imported_cycle_id?: string | null;
					imported_routine_id?: string | null;
					item_type: string;
					saved_at?: string;
					shared_item_id: string;
					user_id: string;
				};
				Update: {
					id?: string;
					imported_cycle_id?: string | null;
					imported_routine_id?: string | null;
					item_type?: string;
					saved_at?: string;
					shared_item_id?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "saved_community_items_imported_cycle_id_fkey";
						columns: ["imported_cycle_id"];
						isOneToOne: false;
						referencedRelation: "training_cycles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "saved_community_items_imported_routine_id_fkey";
						columns: ["imported_routine_id"];
						isOneToOne: false;
						referencedRelation: "routines";
						referencedColumns: ["id"];
					},
				];
			};
			session_phase_statistics: {
				Row: {
					concentric_kg_avg: number | null;
					concentric_kg_max: number | null;
					concentric_vel_avg: number | null;
					concentric_vel_max: number | null;
					concentric_watt_avg: number | null;
					concentric_watt_max: number | null;
					created_at: string | null;
					eccentric_kg_avg: number | null;
					eccentric_kg_max: number | null;
					eccentric_vel_avg: number | null;
					eccentric_vel_max: number | null;
					eccentric_watt_avg: number | null;
					eccentric_watt_max: number | null;
					id: string;
					session_id: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					concentric_kg_avg?: number | null;
					concentric_kg_max?: number | null;
					concentric_vel_avg?: number | null;
					concentric_vel_max?: number | null;
					concentric_watt_avg?: number | null;
					concentric_watt_max?: number | null;
					created_at?: string | null;
					eccentric_kg_avg?: number | null;
					eccentric_kg_max?: number | null;
					eccentric_vel_avg?: number | null;
					eccentric_vel_max?: number | null;
					eccentric_watt_avg?: number | null;
					eccentric_watt_max?: number | null;
					id?: string;
					session_id: string;
					user_id: string;
				};
				Update: {
					concentric_kg_avg?: number | null;
					concentric_kg_max?: number | null;
					concentric_vel_avg?: number | null;
					concentric_vel_max?: number | null;
					concentric_watt_avg?: number | null;
					concentric_watt_max?: number | null;
					created_at?: string | null;
					eccentric_kg_avg?: number | null;
					eccentric_kg_max?: number | null;
					eccentric_vel_avg?: number | null;
					eccentric_vel_max?: number | null;
					eccentric_watt_avg?: number | null;
					eccentric_watt_max?: number | null;
					id?: string;
					session_id?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "session_phase_statistics_session_id_fkey";
						columns: ["session_id"];
						isOneToOne: true;
						referencedRelation: "workout_sessions";
						referencedColumns: ["id"];
					},
				];
			};
			set_telemetry: {
				Row: {
					cable: string[];
					created_at: string;
					force_n: number[];
					ids: string[];
					metric_unit_versions: number[] | null;
					position_mm: number[];
					sample_count: number;
					set_id: string;
					timestamp_ms: number[];
					updated_at: string;
					user_id: string;
					velocity_mps: number[];
				};
				ComputedFields: never;
				Insert: {
					cable: string[];
					created_at?: string;
					force_n: number[];
					ids: string[];
					metric_unit_versions?: number[] | null;
					position_mm: number[];
					sample_count: number;
					set_id: string;
					timestamp_ms: number[];
					updated_at?: string;
					user_id: string;
					velocity_mps: number[];
				};
				Update: {
					cable?: string[];
					created_at?: string;
					force_n?: number[];
					ids?: string[];
					metric_unit_versions?: number[] | null;
					position_mm?: number[];
					sample_count?: number;
					set_id?: string;
					timestamp_ms?: number[];
					updated_at?: string;
					user_id?: string;
					velocity_mps?: number[];
				};
				Relationships: [
					{
						foreignKeyName: "set_telemetry_set_id_fkey";
						columns: ["set_id"];
						isOneToOne: true;
						referencedRelation: "sets";
						referencedColumns: ["id"];
					},
				];
			};
			set_telemetry_sample_ids: {
				Row: {
					id: string;
					set_id: string;
				};
				ComputedFields: never;
				Insert: {
					id: string;
					set_id: string;
				};
				Update: {
					id?: string;
					set_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "set_telemetry_sample_ids_set_id_fkey";
						columns: ["set_id"];
						isOneToOne: false;
						referencedRelation: "set_telemetry";
						referencedColumns: ["set_id"];
					},
				];
			};
			sets: {
				Row: {
					actual_reps: number;
					exercise_id: string;
					id: string;
					is_pr: boolean;
					notes: string | null;
					rpe: number | null;
					set_number: number;
					target_reps: number | null;
					user_id: string;
					weight_kg: number;
					workout_mode: string | null;
				};
				ComputedFields: never;
				Insert: {
					actual_reps?: number;
					exercise_id: string;
					id?: string;
					is_pr?: boolean;
					notes?: string | null;
					rpe?: number | null;
					set_number: number;
					target_reps?: number | null;
					user_id: string;
					weight_kg?: number;
					workout_mode?: string | null;
				};
				Update: {
					actual_reps?: number;
					exercise_id?: string;
					id?: string;
					is_pr?: boolean;
					notes?: string | null;
					rpe?: number | null;
					set_number?: number;
					target_reps?: number | null;
					user_id?: string;
					weight_kg?: number;
					workout_mode?: string | null;
				};
				Relationships: [
					{
						foreignKeyName: "sets_exercise_id_fkey";
						columns: ["exercise_id"];
						isOneToOne: false;
						referencedRelation: "exercises";
						referencedColumns: ["id"];
					},
				];
			};
			shared_cycles: {
				Row: {
					comment_count: number;
					cycle_id: string;
					cycle_snapshot: Json | null;
					description: string;
					difficulty: string;
					duration_weeks: number;
					hot_score: number;
					id: string;
					name: string;
					save_count: number;
					shared_at: string;
					tags: string[];
					updated_at: string;
					user_id: string | null;
					vote_count: number;
				};
				ComputedFields: never;
				Insert: {
					comment_count?: number;
					cycle_id: string;
					cycle_snapshot?: Json | null;
					description?: string;
					difficulty?: string;
					duration_weeks?: number;
					hot_score?: number;
					id?: string;
					name: string;
					save_count?: number;
					shared_at?: string;
					tags?: string[];
					updated_at?: string;
					user_id?: string | null;
					vote_count?: number;
				};
				Update: {
					comment_count?: number;
					cycle_id?: string;
					cycle_snapshot?: Json | null;
					description?: string;
					difficulty?: string;
					duration_weeks?: number;
					hot_score?: number;
					id?: string;
					name?: string;
					save_count?: number;
					shared_at?: string;
					tags?: string[];
					updated_at?: string;
					user_id?: string | null;
					vote_count?: number;
				};
				Relationships: [
					{
						foreignKeyName: "shared_cycles_cycle_id_fkey";
						columns: ["cycle_id"];
						isOneToOne: false;
						referencedRelation: "training_cycles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "shared_cycles_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "creator_stats";
						referencedColumns: ["user_id"];
					},
					{
						foreignKeyName: "shared_cycles_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "shared_cycles_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "public_profiles";
						referencedColumns: ["id"];
					},
				];
			};
			shared_routines: {
				Row: {
					comment_count: number;
					description: string;
					difficulty: string;
					estimated_duration: number;
					exercise_count: number;
					exercises_snapshot: Json | null;
					hot_score: number;
					id: string;
					name: string;
					routine_id: string;
					save_count: number;
					shared_at: string;
					tags: string[];
					updated_at: string;
					user_id: string | null;
					vote_count: number;
				};
				ComputedFields: never;
				Insert: {
					comment_count?: number;
					description?: string;
					difficulty?: string;
					estimated_duration?: number;
					exercise_count?: number;
					exercises_snapshot?: Json | null;
					hot_score?: number;
					id?: string;
					name: string;
					routine_id: string;
					save_count?: number;
					shared_at?: string;
					tags?: string[];
					updated_at?: string;
					user_id?: string | null;
					vote_count?: number;
				};
				Update: {
					comment_count?: number;
					description?: string;
					difficulty?: string;
					estimated_duration?: number;
					exercise_count?: number;
					exercises_snapshot?: Json | null;
					hot_score?: number;
					id?: string;
					name?: string;
					routine_id?: string;
					save_count?: number;
					shared_at?: string;
					tags?: string[];
					updated_at?: string;
					user_id?: string | null;
					vote_count?: number;
				};
				Relationships: [
					{
						foreignKeyName: "shared_routines_routine_id_fkey";
						columns: ["routine_id"];
						isOneToOne: false;
						referencedRelation: "routines";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "shared_routines_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "creator_stats";
						referencedColumns: ["user_id"];
					},
					{
						foreignKeyName: "shared_routines_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "profiles";
						referencedColumns: ["id"];
					},
					{
						foreignKeyName: "shared_routines_user_id_profiles_fkey";
						columns: ["user_id"];
						isOneToOne: false;
						referencedRelation: "public_profiles";
						referencedColumns: ["id"];
					},
				];
			};
			subscription_events: {
				Row: {
					cancel_at_period_end: boolean | null;
					current_period_end: string | null;
					current_period_start: string | null;
					environment: string | null;
					event_recorded_at: string;
					id: string;
					last_event_id: string | null;
					last_event_occurred_at: string | null;
					note: string | null;
					operation: string;
					paddle_customer_id: string | null;
					paddle_subscription_id: string | null;
					price_id: string | null;
					row_snapshot: NonNullable<Json>;
					status: string | null;
					subscription_created_at: string | null;
					subscription_row_id: string | null;
					subscription_updated_at: string | null;
					tier: string | null;
					user_id: string | null;
				};
				ComputedFields: never;
				Insert: {
					cancel_at_period_end?: boolean | null;
					current_period_end?: string | null;
					current_period_start?: string | null;
					environment?: string | null;
					event_recorded_at?: string;
					id?: string;
					last_event_id?: string | null;
					last_event_occurred_at?: string | null;
					note?: string | null;
					operation: string;
					paddle_customer_id?: string | null;
					paddle_subscription_id?: string | null;
					price_id?: string | null;
					row_snapshot?: NonNullable<Json>;
					status?: string | null;
					subscription_created_at?: string | null;
					subscription_row_id?: string | null;
					subscription_updated_at?: string | null;
					tier?: string | null;
					user_id?: string | null;
				};
				Update: {
					cancel_at_period_end?: boolean | null;
					current_period_end?: string | null;
					current_period_start?: string | null;
					environment?: string | null;
					event_recorded_at?: string;
					id?: string;
					last_event_id?: string | null;
					last_event_occurred_at?: string | null;
					note?: string | null;
					operation?: string;
					paddle_customer_id?: string | null;
					paddle_subscription_id?: string | null;
					price_id?: string | null;
					row_snapshot?: NonNullable<Json>;
					status?: string | null;
					subscription_created_at?: string | null;
					subscription_row_id?: string | null;
					subscription_updated_at?: string | null;
					tier?: string | null;
					user_id?: string | null;
				};
				Relationships: [];
			};
			subscriptions: {
				Row: {
					cancel_at_period_end: boolean | null;
					created_at: string | null;
					current_period_end: string | null;
					current_period_start: string | null;
					environment: string | null;
					id: string;
					last_event_id: string | null;
					last_event_occurred_at: string | null;
					paddle_customer_id: string | null;
					paddle_subscription_id: string | null;
					price_id: string | null;
					status: string;
					tier: string;
					updated_at: string | null;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					cancel_at_period_end?: boolean | null;
					created_at?: string | null;
					current_period_end?: string | null;
					current_period_start?: string | null;
					environment?: string | null;
					id?: string;
					last_event_id?: string | null;
					last_event_occurred_at?: string | null;
					paddle_customer_id?: string | null;
					paddle_subscription_id?: string | null;
					price_id?: string | null;
					status: string;
					tier: string;
					updated_at?: string | null;
					user_id: string;
				};
				Update: {
					cancel_at_period_end?: boolean | null;
					created_at?: string | null;
					current_period_end?: string | null;
					current_period_start?: string | null;
					environment?: string | null;
					id?: string;
					last_event_id?: string | null;
					last_event_occurred_at?: string | null;
					paddle_customer_id?: string | null;
					paddle_subscription_id?: string | null;
					price_id?: string | null;
					status?: string;
					tier?: string;
					updated_at?: string | null;
					user_id?: string;
				};
				Relationships: [];
			};
			sync_queue: {
				Row: {
					completed_at: string | null;
					created_at: string | null;
					error_message: string | null;
					id: string;
					provider: string;
					retry_count: number | null;
					started_at: string | null;
					status: string | null;
					sync_type: string | null;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					completed_at?: string | null;
					created_at?: string | null;
					error_message?: string | null;
					id?: string;
					provider: string;
					retry_count?: number | null;
					started_at?: string | null;
					status?: string | null;
					sync_type?: string | null;
					user_id: string;
				};
				Update: {
					completed_at?: string | null;
					created_at?: string | null;
					error_message?: string | null;
					id?: string;
					provider?: string;
					retry_count?: number | null;
					started_at?: string | null;
					status?: string | null;
					sync_type?: string | null;
					user_id?: string;
				};
				Relationships: [];
			};
			sync_tombstones: {
				Row: {
					client_deleted_at: string;
					deleted_at: string;
					entity: string;
					entity_id: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					client_deleted_at?: string;
					deleted_at?: string;
					entity: string;
					entity_id: string;
					user_id: string;
				};
				Update: {
					client_deleted_at?: string;
					deleted_at?: string;
					entity?: string;
					entity_id?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			telemetry_analysis: {
				Row: {
					analysis_type: string;
					computed_at: string;
					id: string;
					result: NonNullable<Json>;
					set_id: string;
					user_id: string;
					worker_version: string | null;
				};
				ComputedFields: never;
				Insert: {
					analysis_type: string;
					computed_at?: string;
					id?: string;
					result: NonNullable<Json>;
					set_id: string;
					user_id: string;
					worker_version?: string | null;
				};
				Update: {
					analysis_type?: string;
					computed_at?: string;
					id?: string;
					result?: NonNullable<Json>;
					set_id?: string;
					user_id?: string;
					worker_version?: string | null;
				};
				Relationships: [];
			};
			training_cycle_deletion_tombstones: {
				Row: {
					cycle_id: string;
					deleted_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					cycle_id: string;
					deleted_at: string;
					user_id: string;
				};
				Update: {
					cycle_id?: string;
					deleted_at?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			training_cycles: {
				Row: {
					client_updated_at: string | null;
					current_week: number;
					deload_settings: Json | null;
					description: string | null;
					duration_weeks: number;
					id: string;
					last_used_at: string | null;
					local_profile_id: string | null;
					name: string;
					portal_duration_set_at: string | null;
					portal_edited_at: string | null;
					progress_state: Json | null;
					progression_settings: Json | null;
					rest_days: number;
					started_at: string | null;
					status: string;
					template_id: string | null;
					updated_at: string;
					user_id: string;
					workout_days: number;
				};
				ComputedFields: never;
				Insert: {
					client_updated_at?: string | null;
					current_week?: number;
					deload_settings?: Json | null;
					description?: string | null;
					duration_weeks?: number;
					id?: string;
					last_used_at?: string | null;
					local_profile_id?: string | null;
					name: string;
					portal_duration_set_at?: string | null;
					portal_edited_at?: string | null;
					progress_state?: Json | null;
					progression_settings?: Json | null;
					rest_days?: number;
					started_at?: string | null;
					status?: string;
					template_id?: string | null;
					updated_at?: string;
					user_id: string;
					workout_days?: number;
				};
				Update: {
					client_updated_at?: string | null;
					current_week?: number;
					deload_settings?: Json | null;
					description?: string | null;
					duration_weeks?: number;
					id?: string;
					last_used_at?: string | null;
					local_profile_id?: string | null;
					name?: string;
					portal_duration_set_at?: string | null;
					portal_edited_at?: string | null;
					progress_state?: Json | null;
					progression_settings?: Json | null;
					rest_days?: number;
					started_at?: string | null;
					status?: string;
					template_id?: string | null;
					updated_at?: string;
					user_id?: string;
					workout_days?: number;
				};
				Relationships: [
					{
						foreignKeyName: "fk_training_cycles_profile";
						columns: ["user_id", "local_profile_id"];
						isOneToOne: false;
						referencedRelation: "local_profiles";
						referencedColumns: ["user_id", "id"];
					},
				];
			};
			user_blocks: {
				Row: {
					blocked_id: string;
					blocker_id: string;
					created_at: string;
					id: string;
				};
				ComputedFields: never;
				Insert: {
					blocked_id: string;
					blocker_id: string;
					created_at?: string;
					id?: string;
				};
				Update: {
					blocked_id?: string;
					blocker_id?: string;
					created_at?: string;
					id?: string;
				};
				Relationships: [];
			};
			user_goals: {
				Row: {
					completed_at: string | null;
					created_at: string;
					deadline: string | null;
					exercise_id: string | null;
					exercise_name: string | null;
					goal_type: string;
					id: string;
					last_snapshot_at: string | null;
					period: string;
					predicted_completion_date: string | null;
					status: string;
					target_basis: string;
					target_unit: string;
					target_value: number;
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					completed_at?: string | null;
					created_at?: string;
					deadline?: string | null;
					exercise_id?: string | null;
					exercise_name?: string | null;
					goal_type: string;
					id?: string;
					last_snapshot_at?: string | null;
					period?: string;
					predicted_completion_date?: string | null;
					status?: string;
					target_basis: string;
					target_unit: string;
					target_value: number;
					updated_at?: string;
					user_id: string;
				};
				Update: {
					completed_at?: string | null;
					created_at?: string;
					deadline?: string | null;
					exercise_id?: string | null;
					exercise_name?: string | null;
					goal_type?: string;
					id?: string;
					last_snapshot_at?: string | null;
					period?: string;
					predicted_completion_date?: string | null;
					status?: string;
					target_basis?: string;
					target_unit?: string;
					target_value?: number;
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "user_goals_exercise_id_fkey";
						columns: ["exercise_id"];
						isOneToOne: false;
						referencedRelation: "exercise_catalog";
						referencedColumns: ["id"];
					},
				];
			};
			user_insights: {
				Row: {
					created_at: string | null;
					description: string;
					expires_at: string | null;
					id: string;
					insight_type: string;
					metric_delta: number | null;
					metric_name: string | null;
					metric_unit: string | null;
					metric_value: number | null;
					period: string;
					recommendation: string | null;
					title: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string | null;
					description: string;
					expires_at?: string | null;
					id?: string;
					insight_type: string;
					metric_delta?: number | null;
					metric_name?: string | null;
					metric_unit?: string | null;
					metric_value?: number | null;
					period?: string;
					recommendation?: string | null;
					title: string;
					user_id: string;
				};
				Update: {
					created_at?: string | null;
					description?: string;
					expires_at?: string | null;
					id?: string;
					insight_type?: string;
					metric_delta?: number | null;
					metric_name?: string | null;
					metric_unit?: string | null;
					metric_value?: number | null;
					period?: string;
					recommendation?: string | null;
					title?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			user_integrations: {
				Row: {
					backfill_after: string | null;
					backfill_before: string | null;
					backfill_started_at: string | null;
					connected_at: string | null;
					error_message: string | null;
					id: string;
					last_sync_at: string | null;
					provider: string;
					provider_user_id: string | null;
					status: string | null;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					backfill_after?: string | null;
					backfill_before?: string | null;
					backfill_started_at?: string | null;
					connected_at?: string | null;
					error_message?: string | null;
					id?: string;
					last_sync_at?: string | null;
					provider: string;
					provider_user_id?: string | null;
					status?: string | null;
					user_id: string;
				};
				Update: {
					backfill_after?: string | null;
					backfill_before?: string | null;
					backfill_started_at?: string | null;
					connected_at?: string | null;
					error_message?: string | null;
					id?: string;
					last_sync_at?: string | null;
					provider?: string;
					provider_user_id?: string | null;
					status?: string | null;
					user_id?: string;
				};
				Relationships: [];
			};
			user_onboarding: {
				Row: {
					completed_at: string | null;
					created_at: string;
					dismissed_hints: NonNullable<Json>;
					dismissed_whats_new: boolean;
					id: string;
					user_id: string;
					version_seen: string | null;
				};
				ComputedFields: never;
				Insert: {
					completed_at?: string | null;
					created_at?: string;
					dismissed_hints?: NonNullable<Json>;
					dismissed_whats_new?: boolean;
					id?: string;
					user_id: string;
					version_seen?: string | null;
				};
				Update: {
					completed_at?: string | null;
					created_at?: string;
					dismissed_hints?: NonNullable<Json>;
					dismissed_whats_new?: boolean;
					id?: string;
					user_id?: string;
					version_seen?: string | null;
				};
				Relationships: [];
			};
			vbt_assessments: {
				Row: {
					assessment_session_id: string | null;
					created_at: string | null;
					estimated_1rm_kg: number;
					exercise_id: string;
					id: string;
					load_velocity_data: Json | null;
					user_id: string;
					user_override_kg: number | null;
				};
				ComputedFields: never;
				Insert: {
					assessment_session_id?: string | null;
					created_at?: string | null;
					estimated_1rm_kg: number;
					exercise_id: string;
					id?: string;
					load_velocity_data?: Json | null;
					user_id: string;
					user_override_kg?: number | null;
				};
				Update: {
					assessment_session_id?: string | null;
					created_at?: string | null;
					estimated_1rm_kg?: number;
					exercise_id?: string;
					id?: string;
					load_velocity_data?: Json | null;
					user_id?: string;
					user_override_kg?: number | null;
				};
				Relationships: [];
			};
			wearable_daily_summaries: {
				Row: {
					awake_minutes: number | null;
					body_battery: number | null;
					created_at: string;
					deep_sleep_minutes: number | null;
					hr_zones: Json | null;
					hrv_ms: number | null;
					id: string;
					light_sleep_minutes: number | null;
					provider: string;
					rem_sleep_minutes: number | null;
					resting_hr: number | null;
					sleep_duration_minutes: number | null;
					sleep_score: number | null;
					stress_score: number | null;
					summary_date: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					awake_minutes?: number | null;
					body_battery?: number | null;
					created_at?: string;
					deep_sleep_minutes?: number | null;
					hr_zones?: Json | null;
					hrv_ms?: number | null;
					id?: string;
					light_sleep_minutes?: number | null;
					provider: string;
					rem_sleep_minutes?: number | null;
					resting_hr?: number | null;
					sleep_duration_minutes?: number | null;
					sleep_score?: number | null;
					stress_score?: number | null;
					summary_date: string;
					user_id: string;
				};
				Update: {
					awake_minutes?: number | null;
					body_battery?: number | null;
					created_at?: string;
					deep_sleep_minutes?: number | null;
					hr_zones?: Json | null;
					hrv_ms?: number | null;
					id?: string;
					light_sleep_minutes?: number | null;
					provider?: string;
					rem_sleep_minutes?: number | null;
					resting_hr?: number | null;
					sleep_duration_minutes?: number | null;
					sleep_score?: number | null;
					stress_score?: number | null;
					summary_date?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			webhook_deliveries: {
				Row: {
					attempt_count: number;
					claimed_at: string | null;
					created_at: string;
					duration_ms: number | null;
					endpoint_id: string;
					entity: string;
					entity_id: string;
					event_type: string | null;
					finished_at: string | null;
					id: string;
					last_error_code: string | null;
					last_status_code: number | null;
					next_attempt_at: string;
					status: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					attempt_count?: number;
					claimed_at?: string | null;
					created_at?: string;
					duration_ms?: number | null;
					endpoint_id: string;
					entity: string;
					entity_id: string;
					event_type?: string | null;
					finished_at?: string | null;
					id?: string;
					last_error_code?: string | null;
					last_status_code?: number | null;
					next_attempt_at?: string;
					status?: string;
					user_id: string;
				};
				Update: {
					attempt_count?: number;
					claimed_at?: string | null;
					created_at?: string;
					duration_ms?: number | null;
					endpoint_id?: string;
					entity?: string;
					entity_id?: string;
					event_type?: string | null;
					finished_at?: string | null;
					id?: string;
					last_error_code?: string | null;
					last_status_code?: number | null;
					next_attempt_at?: string;
					status?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "webhook_deliveries_endpoint_fkey";
						columns: ["endpoint_id", "user_id"];
						isOneToOne: false;
						referencedRelation: "webhook_endpoints";
						referencedColumns: ["id", "user_id"];
					},
				];
			};
			webhook_endpoint_secrets: {
				Row: {
					custom_header_value_enc: string | null;
					endpoint_id: string;
					previous_expires_at: string | null;
					previous_signing_secret_enc: string | null;
					signing_secret_enc: string;
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					custom_header_value_enc?: string | null;
					endpoint_id: string;
					previous_expires_at?: string | null;
					previous_signing_secret_enc?: string | null;
					signing_secret_enc: string;
					updated_at?: string;
					user_id: string;
				};
				Update: {
					custom_header_value_enc?: string | null;
					endpoint_id?: string;
					previous_expires_at?: string | null;
					previous_signing_secret_enc?: string | null;
					signing_secret_enc?: string;
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: "webhook_endpoint_secrets_endpoint_fkey";
						columns: ["endpoint_id", "user_id"];
						isOneToOne: false;
						referencedRelation: "webhook_endpoints";
						referencedColumns: ["id", "user_id"];
					},
				];
			};
			webhook_endpoints: {
				Row: {
					consecutive_failures: number;
					created_at: string;
					custom_header_name: string | null;
					disabled_reason: string | null;
					id: string;
					label: string;
					last_failure_at: string | null;
					last_success_at: string | null;
					scopes: string[];
					signing_key_hint: string;
					status: string;
					updated_at: string;
					url: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					consecutive_failures?: number;
					created_at?: string;
					custom_header_name?: string | null;
					disabled_reason?: string | null;
					id?: string;
					label: string;
					last_failure_at?: string | null;
					last_success_at?: string | null;
					scopes: string[];
					signing_key_hint: string;
					status?: string;
					updated_at?: string;
					url: string;
					user_id: string;
				};
				Update: {
					consecutive_failures?: number;
					created_at?: string;
					custom_header_name?: string | null;
					disabled_reason?: string | null;
					id?: string;
					label?: string;
					last_failure_at?: string | null;
					last_success_at?: string | null;
					scopes?: string[];
					signing_key_hint?: string;
					status?: string;
					updated_at?: string;
					url?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			workout_deletion_tombstones: {
				Row: {
					component_session_id: string | null;
					deleted_at: string;
					mutation_id: string;
					portal_session_id: string;
					profile_id: string | null;
					recorded_at: string;
					request_hash: string;
					scope: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					component_session_id?: string | null;
					deleted_at: string;
					mutation_id: string;
					portal_session_id: string;
					profile_id?: string | null;
					recorded_at?: string;
					request_hash: string;
					scope: string;
					user_id: string;
				};
				Update: {
					component_session_id?: string | null;
					deleted_at?: string;
					mutation_id?: string;
					portal_session_id?: string;
					profile_id?: string | null;
					recorded_at?: string;
					request_hash?: string;
					scope?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			workout_sessions: {
				Row: {
					avg_asymmetry_pct: number | null;
					avg_velocity_mps: number | null;
					child_write_token: string | null;
					client_updated_at: string | null;
					completed_at: string | null;
					deload_warnings: number | null;
					dominant_side: string | null;
					duration_seconds: number;
					eccentric_load: number | null;
					echo_level: number | null;
					estimated_calories: number | null;
					exercise_count: number;
					form_score: number | null;
					heaviest_lift_kg: number | null;
					id: string;
					local_profile_id: string | null;
					metric_unit_version: number | null;
					name: string | null;
					notes: string | null;
					peak_force_n: number | null;
					pr_count: number;
					rom_violations: number | null;
					routine_name: string | null;
					routine_session_id: string | null;
					set_count: number;
					spotter_activations: number | null;
					started_at: string;
					strength_profile: string | null;
					total_volume: number;
					updated_at: string | null;
					user_id: string;
					velocity_loss_pct: number | null;
					warmup_reps: number | null;
					working_reps: number | null;
					workout_mode: string | null;
				};
				ComputedFields: never;
				Insert: {
					avg_asymmetry_pct?: number | null;
					avg_velocity_mps?: number | null;
					child_write_token?: string | null;
					client_updated_at?: string | null;
					completed_at?: string | null;
					deload_warnings?: number | null;
					dominant_side?: string | null;
					duration_seconds?: number;
					eccentric_load?: number | null;
					echo_level?: number | null;
					estimated_calories?: number | null;
					exercise_count?: number;
					form_score?: number | null;
					heaviest_lift_kg?: number | null;
					id?: string;
					local_profile_id?: string | null;
					metric_unit_version?: number | null;
					name?: string | null;
					notes?: string | null;
					peak_force_n?: number | null;
					pr_count?: number;
					rom_violations?: number | null;
					routine_name?: string | null;
					routine_session_id?: string | null;
					set_count?: number;
					spotter_activations?: number | null;
					started_at?: string;
					strength_profile?: string | null;
					total_volume?: number;
					updated_at?: string | null;
					user_id: string;
					velocity_loss_pct?: number | null;
					warmup_reps?: number | null;
					working_reps?: number | null;
					workout_mode?: string | null;
				};
				Update: {
					avg_asymmetry_pct?: number | null;
					avg_velocity_mps?: number | null;
					child_write_token?: string | null;
					client_updated_at?: string | null;
					completed_at?: string | null;
					deload_warnings?: number | null;
					dominant_side?: string | null;
					duration_seconds?: number;
					eccentric_load?: number | null;
					echo_level?: number | null;
					estimated_calories?: number | null;
					exercise_count?: number;
					form_score?: number | null;
					heaviest_lift_kg?: number | null;
					id?: string;
					local_profile_id?: string | null;
					metric_unit_version?: number | null;
					name?: string | null;
					notes?: string | null;
					peak_force_n?: number | null;
					pr_count?: number;
					rom_violations?: number | null;
					routine_name?: string | null;
					routine_session_id?: string | null;
					set_count?: number;
					spotter_activations?: number | null;
					started_at?: string;
					strength_profile?: string | null;
					total_volume?: number;
					updated_at?: string | null;
					user_id?: string;
					velocity_loss_pct?: number | null;
					warmup_reps?: number | null;
					working_reps?: number | null;
					workout_mode?: string | null;
				};
				Relationships: [
					{
						foreignKeyName: "fk_workout_sessions_profile";
						columns: ["user_id", "local_profile_id"];
						isOneToOne: false;
						referencedRelation: "local_profiles";
						referencedColumns: ["user_id", "id"];
					},
				];
			};
		};
		Views: {
			creator_stats: {
				Row: {
					avatar_url: string | null;
					display_name: string | null;
					featured_count: number | null;
					total_shares: number | null;
					total_upvotes: number | null;
					user_id: string;
				};
				ComputedFields: never;
				Relationships: [];
			};
			public_profiles: {
				Row: {
					avatar_url: string | null;
					display_name: string | null;
					id: string;
					user_id: string | null;
				};
				ComputedFields: never;
				Insert: {
					avatar_url?: string | null;
					display_name?: string | null;
					id?: string | null;
					user_id?: string | null;
				};
				Update: {
					avatar_url?: string | null;
					display_name?: string | null;
					id?: string | null;
					user_id?: string | null;
				};
				Relationships: [];
			};
			rep_telemetry: {
				Row: {
					cable: string | null;
					force_n: number | null;
					id: string | null;
					metric_unit_version: number | null;
					position_mm: number | null;
					set_id: string | null;
					timestamp_ms: number | null;
					user_id: string | null;
					velocity_mps: number | null;
				};
				ComputedFields: never;
				Insert: {
					cable?: string | null;
					force_n?: number | null;
					id?: string | null;
					metric_unit_version?: number | null;
					position_mm?: number | null;
					set_id?: string | null;
					timestamp_ms?: number | null;
					user_id?: string | null;
					velocity_mps?: number | null;
				};
				Update: {
					cable?: string | null;
					force_n?: number | null;
					id?: string | null;
					metric_unit_version?: number | null;
					position_mm?: number | null;
					set_id?: string | null;
					timestamp_ms?: number | null;
					user_id?: string | null;
					velocity_mps?: number | null;
				};
				Relationships: [];
			};
			telemetry_points: {
				Row: {
					cable: string | null;
					force_n: number | null;
					id: string | null;
					metric_unit_version: number | null;
					position_mm: number | null;
					set_id: string | null;
					timestamp_ms: number | null;
					user_id: string | null;
					velocity_mps: number | null;
				};
				ComputedFields: never;
				Insert: {
					cable?: string | null;
					force_n?: number | null;
					id?: string | null;
					metric_unit_version?: number | null;
					position_mm?: number | null;
					set_id?: string | null;
					timestamp_ms?: number | null;
					user_id?: string | null;
					velocity_mps?: number | null;
				};
				Update: {
					cable?: string | null;
					force_n?: number | null;
					id?: string | null;
					metric_unit_version?: number | null;
					position_mm?: number | null;
					set_id?: string | null;
					timestamp_ms?: number | null;
					user_id?: string | null;
					velocity_mps?: number | null;
				};
				Relationships: [];
			};
		};
		Functions: {
			apply_subscription_event: {
				Args: {
					p_cancel_at_period_end: boolean;
					p_current_period_end: string;
					p_current_period_start: string;
					p_last_event_id: string;
					p_last_event_occurred_at: string;
					p_paddle_customer_id: string;
					p_paddle_subscription_id: string;
					p_price_id: string;
					p_status: string;
					p_tier: string;
					p_user_id: string;
				};
				Returns: boolean;
			};
			apply_sync_tombstone_gate: {
				Args: { p_rows: Json; p_user_id: string };
				Returns: {
					entity: string;
					entity_id: string;
					skipped: boolean;
				}[];
			};
			apply_workout_deletions: {
				Args: {
					p_deletions: Json;
					p_request_profile_id: string;
					p_user_id: string;
				};
				Returns: {
					mutation_id: string;
				}[];
			};
			assert_child_payload: {
				Args: { p_error: string; p_payload: Json };
				Returns: undefined;
			};
			backfill_client_updated_at: {
				Args: Record<PropertyKey, never>;
				Returns: undefined;
			};
			bind_integration_tokens: {
				Args: {
					p_access_token: string;
					p_provider: string;
					p_provider_user_id: string;
					p_refresh_token: string;
					p_token_expires_at: string;
					p_user_id: string;
				};
				Returns: undefined;
			};
			bind_paddle_checkout: {
				Args: {
					p_completed_at: string;
					p_customer_id: string;
					p_environment: string;
					p_nonce: string;
					p_price_id: string;
					p_subscription_id: string;
					p_transaction_id: string;
					p_user_id: string;
				};
				Returns: boolean;
			};
			check_rate_limit: {
				Args: {
					p_key: string;
					p_max_requests: number;
					p_user_id: string;
					p_window_seconds: number;
				};
				Returns: {
					allowed: boolean;
					remaining: number;
					retry_after_seconds: number;
				}[];
			};
			claim_webhook_deliveries: {
				Args: {
					p_lease_seconds?: number;
					p_limit?: number;
					p_per_endpoint?: number;
				};
				Returns: {
					delivery_attempt: number;
					delivery_endpoint_id: string;
					delivery_entity: string;
					delivery_entity_id: string;
					delivery_id: string;
					delivery_user_id: string;
				}[];
			};
			cleanup_routine_exercise_orphans: {
				Args: {
					p_keep_ids?: string[];
					p_routine_id: string;
					p_user_id: string;
				};
				Returns: number;
			};
			complete_hevy_export: {
				Args: {
					p_attempt: number;
					p_error_code?: string;
					p_hevy_workout_id?: string;
					p_id: string;
					p_result: string;
					p_retry_at?: string;
				};
				Returns: boolean;
			};
			complete_webhook_delivery: {
				Args: {
					p_attempt: number;
					p_delivery_id: string;
					p_duration_ms?: number;
					p_error_code?: string;
					p_event_type?: string;
					p_outcome: string;
					p_retry_after_seconds?: number;
					p_status_code?: number;
				};
				Returns: string;
			};
			create_cycle_with_days: {
				Args: {
					p_days: Json;
					p_deload_settings: Json;
					p_description: string;
					p_duration_weeks: number;
					p_local_profile_id?: string;
					p_name: string;
					p_progression_settings: Json;
					p_rest_days: number;
					p_started_at: string;
					p_workout_days: number;
				};
				Returns: string;
			};
			create_routine_with_exercises: {
				Args: {
					p_description: string;
					p_estimated_duration: number;
					p_exercise_count: number;
					p_exercises: Json;
					p_local_profile_id?: string;
					p_name: string;
				};
				Returns: string;
			};
			create_webhook_endpoint: {
				Args: {
					p_custom_header_name?: string;
					p_custom_header_value_enc?: string;
					p_label: string;
					p_scopes: string[];
					p_signing_key_hint: string;
					p_signing_secret_enc: string;
					p_url: string;
					p_user_id: string;
				};
				Returns: string;
			};
			delete_cycles_clocked: {
				Args: { p_deletions: Json; p_user_id: string };
				Returns: {
					accepted: boolean;
					existed: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			delete_training_cycle_lww: {
				Args: { p_cycle_id: string; p_updated_at: string };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			delete_training_cycles_lww: {
				Args: { p_rows: Json; p_user_id: string };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			delete_workout_with_tombstone: {
				Args: {
					p_component_session_id: string;
					p_deleted_at: string;
					p_mutation_id: string;
					p_portal_session_id: string;
					p_profile_id: string;
					p_scope: string;
				};
				Returns: {
					mutation_id: string;
				}[];
			};
			derive_gamification_stats: {
				Args: { p_user_id: string };
				Returns: {
					current_streak: number;
					longest_streak: number;
					pr_count: number;
					total_reps: number;
					total_time_seconds: number;
					total_volume_kg: number;
					total_workouts: number;
				}[];
			};
			detect_plateaus: {
				Args: {
					p_profile_id?: string;
					p_user_id: string;
					p_variance_threshold?: number;
					p_window_sessions?: number;
				};
				Returns: {
					coefficient_of_variation: number;
					exercise_name: string;
					is_plateau: boolean;
					recent_avg: number;
					recent_stddev: number;
					session_count: number;
				}[];
			};
			disconnect_integration: {
				Args: { p_provider: string; p_timestamp: string; p_user_id: string };
				Returns: undefined;
			};
			enqueue_webhook_backfill: {
				Args: { p_endpoint_id: string; p_user_id: string };
				Returns: number;
			};
			exercise_frequency: { Args: { p_profile_id?: string }; Returns: Json };
			exercise_names: { Args: { p_profile_id?: string }; Returns: Json };
			exercise_progress_series: {
				Args: { p_exercise: string; p_limit?: number; p_profile_id?: string };
				Returns: {
					estimated_1rm_kg: number;
					exercise_id: string | null;
					exercise_name: string;
					id: string;
					local_profile_id: string | null;
					max_reps: number;
					max_weight_kg: number;
					recorded_at: string;
					session_id: string;
					set_count: number;
					total_volume_kg: number;
					user_id: string;
					velocity_estimated_1rm_kg: number | null;
				}[];
				SetofOptions: {
					from: "*";
					to: "exercise_progress";
					isOneToOne: false;
					isSetofReturn: true;
				};
			};
			exercise_progress_series_many: {
				Args: {
					p_exercises?: string[];
					p_limit_per_exercise?: number;
					p_profile_id?: string;
				};
				Returns: Json;
			};
			export_rep_telemetry_page: {
				Args: {
					p_after_set_id?: string;
					p_target_rows?: number;
					p_user_id: string;
				};
				Returns: Json;
			};
			finish_paddle_checkout: {
				Args: {
					p_canceled?: boolean;
					p_nonce: string;
					p_transaction_id: string;
					p_user_id: string;
				};
				Returns: boolean;
			};
			get_acwr: {
				Args: {
					p_acute_days?: number;
					p_chronic_days?: number;
					p_user_id: string;
				};
				Returns: {
					acute_load: number;
					acwr: number;
					calc_date: string;
					chronic_load: number;
					risk_zone: string;
				}[];
			};
			get_badges_excluding_ids: {
				Args: {
					p_cursor_earned_at?: string;
					p_cursor_id?: string;
					p_known_ids?: string[];
					p_limit?: number;
					p_user_id: string;
				};
				Returns: {
					badge_description: string;
					badge_id: string;
					badge_name: string;
					badge_tier: string;
					earned_at: string;
					id: string;
					user_id: string;
				}[];
			};
			get_blocked_workout_component_ids: {
				Args: { p_components: Json; p_user_id: string };
				Returns: {
					component_id: string;
				}[];
			};
			get_blocked_workout_session_ids: {
				Args: { p_sessions: Json; p_user_id: string };
				Returns: {
					session_id: string;
				}[];
			};
			get_cycles_excluding_ids: {
				Args: {
					p_cursor_id?: string;
					p_cursor_updated_at?: string;
					p_known_ids?: string[];
					p_last_sync_at?: string;
					p_limit?: number;
					p_profile_id?: string;
					p_user_id: string;
				};
				Returns: {
					current_week: number;
					deload_settings: Json;
					description: string;
					duration_weeks: number;
					id: string;
					last_used_at: string;
					local_profile_id: string;
					name: string;
					progression_settings: Json;
					rest_days: number;
					started_at: string;
					status: string;
					template_id: string;
					updated_at: string;
					user_id: string;
					workout_days: number;
				}[];
			};
			get_exercise_mastery_rankings: {
				Args: { result_limit?: number };
				Returns: {
					mastered_count: number;
					rank: number;
					user_id: string;
				}[];
			};
			get_exercise_trend: {
				Args: {
					p_exercise_name: string;
					p_lookback_days?: number;
					p_profile_id?: string;
					p_user_id: string;
				};
				Returns: {
					data_points: number;
					r_squared: number;
					trend_direction: string;
					trend_slope: number;
					weekly_gain: number;
				}[];
			};
			get_goal_progress_cached: {
				Args: { p_user_id: string };
				Returns: {
					current_value: number;
					deadline: string;
					exercise_name: string;
					goal_id: string;
					goal_type: string;
					predicted_completion: string;
					progress_pct: number;
					snapshotted_at: string;
					status: string;
					target_unit: string;
					target_value: number;
				}[];
			};
			get_known_personal_record_changes: {
				Args: {
					p_cursor_id: string;
					p_cursor_updated_at: string;
					p_known_ids: string[];
					p_last_sync_at: string;
					p_limit: number;
					p_profile_id: string;
					p_user_id: string;
				};
				Returns: {
					achieved_at: string;
					deleted_at: string | null;
					exercise_id: string | null;
					exercise_name: string;
					id: string;
					local_profile_id: string | null;
					muscle_group: string;
					previous_value: number | null;
					record_type: string;
					reps: number | null;
					session_id: string | null;
					source: string | null;
					unit: string;
					updated_at: string;
					user_id: string;
					value: number;
					weight_kg: number | null;
					workout_mode: string | null;
					workout_phase: string | null;
				}[];
				SetofOptions: {
					from: "*";
					to: "personal_records";
					isOneToOne: false;
					isSetofReturn: true;
				};
			};
			get_muscle_distribution: {
				Args: { p_profile_id?: string; p_user_id: string };
				Returns: {
					name: string;
					value: number;
				}[];
			};
			get_percentile_rank: {
				Args: {
					p_metric_key?: string;
					p_metric_type: string;
					p_user_id: string;
				};
				Returns: {
					percentile: number;
					rank_description: string;
					user_value: number;
				}[];
			};
			get_personal_record_identity_candidates: {
				Args: {
					p_achieved_at: string[];
					p_after_id?: string;
					p_ids?: string[];
					p_limit?: number;
					p_user_id: string;
				};
				Returns: {
					achieved_at: string;
					deleted_at: string;
					exercise_id: string;
					exercise_name: string;
					id: string;
					local_profile_id: string;
					record_type: string;
					updated_at: string;
					workout_phase: string;
				}[];
			};
			get_personal_record_tombstones: {
				Args: {
					p_cursor_id?: string;
					p_cursor_updated_at?: string;
					p_known_ids?: string[];
					p_last_sync_at?: string;
					p_limit?: number;
					p_profile_id?: string;
					p_user_id: string;
				};
				Returns: {
					achieved_at: string;
					deleted_at: string | null;
					exercise_id: string | null;
					exercise_name: string;
					id: string;
					local_profile_id: string | null;
					muscle_group: string;
					previous_value: number | null;
					record_type: string;
					reps: number | null;
					session_id: string | null;
					source: string | null;
					unit: string;
					updated_at: string;
					user_id: string;
					value: number;
					weight_kg: number | null;
					workout_mode: string | null;
					workout_phase: string | null;
				}[];
				SetofOptions: {
					from: "*";
					to: "personal_records";
					isOneToOne: false;
					isSetofReturn: true;
				};
			};
			get_personal_records_excluding_ids: {
				Args: {
					p_cursor_id?: string;
					p_cursor_updated_at?: string;
					p_known_ids?: string[];
					p_limit?: number;
					p_profile_id?: string;
					p_user_id: string;
				};
				Returns: {
					achieved_at: string;
					deleted_at: string | null;
					exercise_id: string | null;
					exercise_name: string;
					id: string;
					local_profile_id: string | null;
					muscle_group: string;
					previous_value: number | null;
					record_type: string;
					reps: number | null;
					session_id: string | null;
					source: string | null;
					unit: string;
					updated_at: string;
					user_id: string;
					value: number;
					weight_kg: number | null;
					workout_mode: string | null;
					workout_phase: string | null;
				}[];
				SetofOptions: {
					from: "*";
					to: "personal_records";
					isOneToOne: false;
					isSetofReturn: true;
				};
			};
			get_pr_count_rankings: {
				Args: { result_limit?: number };
				Returns: {
					pr_count: number;
					rank: number;
					user_id: string;
				}[];
			};
			get_profile_stats: {
				Args: { p_user_id: string };
				Returns: {
					best_streak: number;
					current_streak: number;
					longest_streak: number;
					pr_count: number;
					total_volume_kg: number;
					total_workouts: number;
				}[];
			};
			get_routines_excluding_ids: {
				Args: {
					p_cursor_id?: string;
					p_cursor_updated_at?: string;
					p_known_ids?: string[];
					p_last_sync_at?: string;
					p_limit?: number;
					p_profile_id?: string;
					p_user_id: string;
				};
				Returns: {
					description: string;
					estimated_duration: number;
					exercise_count: number;
					id: string;
					is_favorite: boolean;
					local_profile_id: string;
					name: string;
					times_completed: number;
					updated_at: string;
					user_id: string;
				}[];
			};
			get_sessions_excluding_ids: {
				Args: {
					p_cursor_id?: string;
					p_cursor_updated_at?: string;
					p_known_ids?: string[];
					p_last_sync_at?: string;
					p_limit?: number;
					p_profile_id?: string;
					p_user_id: string;
				};
				Returns: {
					avg_asymmetry_pct: number;
					avg_velocity_mps: number;
					client_updated_at: string;
					deload_warnings: number;
					dominant_side: string;
					duration_seconds: number;
					eccentric_load: number;
					echo_level: number;
					estimated_calories: number;
					exercise_count: number;
					form_score: number;
					heaviest_lift_kg: number;
					id: string;
					local_profile_id: string;
					metric_unit_version: number;
					name: string;
					notes: string;
					peak_force_n: number;
					pr_count: number;
					rom_violations: number;
					routine_name: string;
					routine_session_id: string;
					set_count: number;
					spotter_activations: number;
					started_at: string;
					strength_profile: string;
					total_volume: number;
					updated_at: string;
					user_id: string;
					velocity_loss_pct: number;
					warmup_reps: number;
					working_reps: number;
					workout_mode: string;
				}[];
			};
			get_sync_tombstones: {
				Args: {
					p_entity?: string;
					p_ids?: string[];
					p_since?: string;
					p_user_id: string;
				};
				Returns: {
					deleted_at: string;
					entity: string;
					entity_id: string;
				}[];
			};
			get_user_pr_rank: {
				Args: { target_user_id: string };
				Returns: {
					pr_count: number;
					rank: number;
					user_id: string;
				}[];
			};
			get_volume_comparison: {
				Args: { p_days?: number; p_profile_id?: string; p_user_id: string };
				Returns: {
					avg_volume: number;
					period: string;
					session_count: number;
					total_duration: number;
					total_sets: number;
					total_volume: number;
				}[];
			};
			get_volume_rolling_avg: {
				Args: {
					p_lookback_days?: number;
					p_profile_id?: string;
					p_user_id: string;
					p_window_days?: number;
				};
				Returns: {
					daily_volume: number;
					rolling_avg: number;
					workout_date: string;
				}[];
			};
			get_wearable_trends: {
				Args: { p_lookback_days?: number; p_user_id: string };
				Returns: {
					hrv_7d_avg: number;
					hrv_ms: number;
					resting_hr: number;
					resting_hr_7d_avg: number;
					sleep_score: number;
					sleep_score_7d_avg: number;
					summary_date: string;
				}[];
			};
			get_workout_streak: {
				Args: { p_profile_id?: string; p_user_id: string };
				Returns: number;
			};
			hevy_export_account_changed: {
				Args: { p_new_hevy_user_id: string; p_user_id: string };
				Returns: number;
			};
			hevy_export_claim: {
				Args: {
					p_lease_seconds: number;
					p_per_user: number;
					p_users: number;
					p_worker: string;
				};
				Returns: {
					attempt_count: number;
					claimed_at: string | null;
					created_at: string;
					export_ref: string;
					first_post_at: string | null;
					hevy_user_id: string | null;
					hevy_workout_id: string | null;
					id: string;
					last_error_code: string | null;
					next_attempt_at: string;
					sent_at: string | null;
					session_id: string;
					status: string;
					user_id: string;
				}[];
				SetofOptions: {
					from: "*";
					to: "hevy_exports";
					isOneToOne: false;
					isSetofReturn: true;
				};
			};
			hevy_export_disable: { Args: { p_user_id: string }; Returns: undefined };
			hevy_export_enable: {
				Args: {
					p_hevy_user_id: string;
					p_profile_id: string;
					p_user_id: string;
				};
				Returns: undefined;
			};
			import_shared_cycle: {
				Args: { p_local_profile_id?: string; p_shared_cycle_id: string };
				Returns: string;
			};
			import_shared_routine: {
				Args: { p_local_profile_id?: string; p_shared_routine_id: string };
				Returns: string;
			};
			insert_routine_exercises_from_snapshot: {
				Args: { p_routine_id: string; p_snapshot: Json };
				Returns: undefined;
			};
			insights_batch_candidates: {
				Args: { p_cursor?: string; p_limit?: number };
				Returns: {
					user_id: string;
				}[];
			};
			is_paddle_subscription_bound: {
				Args: { p_subscription_id: string; p_user_id: string };
				Returns: boolean;
			};
			jsonb_redact_token_keys: { Args: { data: Json }; Returns: Json };
			kotlin_to_long_or_null: { Args: { p_value: string }; Returns: number };
			local_profile_preference_section_canonical: {
				Args: {
					p_row: Omit<
						Database["public"]["Tables"]["local_profile_preferences"]["Row"],
						Database["public"]["Tables"]["local_profile_preferences"]["ComputedFields"]
					>;
					p_section: string;
				};
				Returns: Json;
			};
			mark_hevy_export_posting: {
				Args: { p_attempt: number; p_hevy_user_id: string; p_id: string };
				Returns: boolean;
			};
			mark_paddle_subscription_terminal: {
				Args: { p_subscription_id: string; p_user_id: string };
				Returns: boolean;
			};
			merge_training_cycles_from_push: {
				Args: { p_cycles: Json; p_use_lww: boolean; p_user_id: string };
				Returns: {
					accepted: boolean;
					client_updated_at: string;
					id: string;
					server_updated_at: string;
					structure_applied: boolean;
				}[];
			};
			mutate_local_profile_preference_section: {
				Args: {
					p_base_revision: number;
					p_document_version: number;
					p_local_profile_id: string;
					p_payload: Json;
					p_section: string;
					p_user_id: string;
				};
				Returns: {
					accepted: boolean;
					canonical_section: Json;
					rejection_reason: string;
					server_revision: number;
				}[];
			};
			normalize_cycle_progression_settings: {
				Args: { p_settings: Json };
				Returns: Json;
			};
			normalize_eccentric_load: { Args: { p_value: string }; Returns: string };
			normalize_echo_level: { Args: { p_value: string }; Returns: string };
			normalize_rep_count_timing: {
				Args: { p_value: string };
				Returns: string;
			};
			normalize_stop_at_position: {
				Args: { p_value: string };
				Returns: string;
			};
			normalize_superset_color: { Args: { p_value: string }; Returns: string };
			normalize_workout_mode: { Args: { p_mode: string }; Returns: string };
			personal_record_bests: { Args: { p_profile_id?: string }; Returns: Json };
			personal_record_history: {
				Args: {
					p_before?: string;
					p_before_id?: string;
					p_limit?: number;
					p_profile_id?: string;
				};
				Returns: {
					achieved_at: string;
					deleted_at: string | null;
					exercise_id: string | null;
					exercise_name: string;
					id: string;
					local_profile_id: string | null;
					muscle_group: string;
					previous_value: number | null;
					record_type: string;
					reps: number | null;
					session_id: string | null;
					source: string | null;
					unit: string;
					updated_at: string;
					user_id: string;
					value: number;
					weight_kg: number | null;
					workout_mode: string | null;
					workout_phase: string | null;
				}[];
				SetofOptions: {
					from: "*";
					to: "personal_records";
					isOneToOne: false;
					isSetofReturn: true;
				};
			};
			profile_workout_stats: {
				Args: { p_profile_id?: string; p_tz?: string };
				Returns: {
					best_streak: number;
					pr_count: number;
					total_volume: number;
					total_workouts: number;
				}[];
			};
			recompute_all_gamification_stats: {
				Args: Record<PropertyKey, never>;
				Returns: number;
			};
			recompute_gamification_stats: {
				Args: { p_user_id: string };
				Returns: undefined;
			};
			record_paddle_checkout_transaction: {
				Args: { p_nonce: string; p_transaction_id: string; p_user_id: string };
				Returns: boolean;
			};
			refresh_community_benchmarks: {
				Args: Record<PropertyKey, never>;
				Returns: undefined;
			};
			refresh_hot_scores: {
				Args: Record<PropertyKey, never>;
				Returns: undefined;
			};
			refresh_leaderboard_snapshots: {
				Args: Record<PropertyKey, never>;
				Returns: undefined;
			};
			replace_session_children: {
				Args: {
					p_exercises: Json;
					p_progress?: Json;
					p_rep_summaries: Json;
					p_rep_telemetry: Json;
					p_session_ids: string[];
					p_sets: Json;
					p_user_id: string;
				};
				Returns: Json;
			};
			replace_session_children_checked: {
				Args: {
					p_completions: Json;
					p_exercises: Json;
					p_parent_write_token: string;
					p_progress: Json;
					p_rep_summaries: Json;
					p_rep_telemetry: Json;
					p_session_ids: string[];
					p_sets: Json;
					p_user_id: string;
				};
				Returns: Json;
			};
			replace_session_children_with_completion: {
				Args: {
					p_completions: Json;
					p_exercises: Json;
					p_progress: Json;
					p_rep_summaries: Json;
					p_rep_telemetry: Json;
					p_session_ids: string[];
					p_sets: Json;
					p_user_id: string;
				};
				Returns: Json;
			};
			replace_user_insights: {
				Args: { p_period: string; p_rows: Json; p_user_id: string };
				Returns: number;
			};
			request_account_deletion: {
				Args: Record<PropertyKey, never>;
				Returns: {
					cancelled_at: string | null;
					claimed_at: string | null;
					executed_at: string | null;
					id: string;
					last_attempt_at: string | null;
					needs_support_reason: string | null;
					previous_cancelled_at: string | null;
					previous_requested_at: string | null;
					requested_at: string;
					rerequest_count: number;
					scheduled_for: string;
					status: string;
					user_id: string;
				};
				SetofOptions: {
					from: "*";
					to: "deletion_requests";
					isOneToOne: true;
					isSetofReturn: false;
				};
			};
			reserve_paddle_checkout: {
				Args: {
					p_environment: string;
					p_expires_at: string;
					p_nonce: string;
					p_price_id: string;
					p_user_id: string;
				};
				Returns: Json;
			};
			rotate_webhook_signing_secret: {
				Args: {
					p_endpoint_id: string;
					p_overlap_seconds?: number;
					p_signing_key_hint: string;
					p_signing_secret_enc: string;
					p_user_id: string;
				};
				Returns: boolean;
			};
			safe_jsonb_int: {
				Args: { p_default: number; p_key: string; p_obj: Json };
				Returns: number;
			};
			safe_jsonb_numeric: {
				Args: { p_default: number; p_key: string; p_obj: Json };
				Returns: number;
			};
			save_sync_state_if_queue_owned: {
				Args: {
					p_attempt?: number;
					p_provider: string;
					p_queue_id: string;
					p_state: Json;
					p_user_id: string;
				};
				Returns: boolean;
			};
			seed_device_gamification_stats: {
				Args: Record<PropertyKey, never>;
				Returns: number;
			};
			session_volume_buckets: {
				Args: { p_period?: string; p_profile_id?: string; p_tz?: string };
				Returns: {
					sessions: number;
					total_duration_seconds: number;
					total_sets: number;
					total_volume: number;
					week_start: string;
				}[];
			};
			set_insights_batch_cursor: {
				Args: { p_cursor: string };
				Returns: undefined;
			};
			set_webhook_endpoint_header: {
				Args: {
					p_custom_header_name?: string;
					p_custom_header_value_enc?: string;
					p_endpoint_id: string;
					p_user_id: string;
				};
				Returns: boolean;
			};
			subscription_tier_for: { Args: { p_user_id: string }; Returns: string };
			sweep_deleted_account_residue: {
				Args: { p_avatar_limit?: number };
				Returns: Json;
			};
			transfer_profile_ownership: {
				Args: { p_transfers: Json; p_user_id: string };
				Returns: {
					mutation_id: string;
				}[];
			};
			update_cycle_with_days: {
				Args: {
					p_cycle_id: string;
					p_days: Json;
					p_deload_settings: Json;
					p_description: string;
					p_duration_weeks: number;
					p_name: string;
					p_progression_settings: Json;
					p_rest_days: number;
					p_started_at: string;
					p_workout_days: number;
				};
				Returns: string;
			};
			update_routine_with_exercises: {
				Args: {
					p_description: string;
					p_estimated_duration: number;
					p_exercise_count: number;
					p_exercises: Json;
					p_name: string;
					p_routine_id: string;
				};
				Returns: string;
			};
			upsert_external_activity_lww: {
				Args: { p_rows: Json };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			upsert_gamification_stats_lww: {
				Args: { p_rows: Json };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			upsert_mobile_custom_exercises: {
				Args: { p_rows: Json; p_user_id: string };
				Returns: boolean;
			};
			upsert_routine_lww: {
				Args: { p_rows: Json };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			upsert_rpg_attributes_lww: {
				Args: { p_rows: Json };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			upsert_set_derived_personal_records: {
				Args: { p_rows: Json; p_user_id: string };
				Returns: number;
			};
			upsert_training_cycle_lww: {
				Args: { p_rows: Json };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			upsert_training_cycles_with_days_lww: {
				Args: { p_days: Json; p_rows: Json; p_user_id: string };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			upsert_workout_session_lww: {
				Args: { p_rows: Json };
				Returns: {
					accepted: boolean;
					id: string;
					server_updated_at: string;
				}[];
			};
			user_has_min_tier: { Args: { min_tier: string }; Returns: boolean };
			user_subscription_tier: {
				Args: Record<PropertyKey, never>;
				Returns: string;
			};
			validate_custom_equipment_document: {
				Args: { p_document: Json };
				Returns: boolean;
			};
			verify_profile_recovery_source: {
				Args: {
					p_cycle_ids: string[];
					p_personal_record_ids: string[];
					p_proof_cycle_ids: string[];
					p_proof_personal_record_ids: string[];
					p_proof_routine_ids: string[];
					p_proof_workout_session_ids: string[];
					p_routine_ids: string[];
					p_source_profile_id: string;
					p_workout_session_ids: string[];
				};
				Returns: {
					authenticated_owner_user_id: string;
					verified: boolean;
					verified_proof_count: number;
				}[];
			};
			workout_current_streak: { Args: { p_user_id: string }; Returns: number };
		};
		Enums: {
			[_ in never]: never;
		};
		CompositeTypes: {
			[_ in never]: never;
		};
	};
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
	keyof Database,
	"public"
>];

export type Tables<
	DefaultSchemaTableNameOrOptions extends
		| keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
				DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
			DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
			Row: infer R;
		}
		? R
		: never
	: DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
				DefaultSchema["Views"])
		? (DefaultSchema["Tables"] &
				DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
				Row: infer R;
			}
			? R
			: never
		: never;

export type TablesInsert<
	DefaultSchemaTableNameOrOptions extends
		| keyof DefaultSchema["Tables"]
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
			Insert: infer I;
		}
		? I
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
		? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
				Insert: infer I;
			}
			? I
			: never
		: never;

export type TablesUpdate<
	DefaultSchemaTableNameOrOptions extends
		| keyof DefaultSchema["Tables"]
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
			Update: infer U;
		}
		? U
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
		? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
				Update: infer U;
			}
			? U
			: never
		: never;

export type Enums<
	DefaultSchemaEnumNameOrOptions extends
		| keyof DefaultSchema["Enums"]
		| { schema: keyof DatabaseWithoutInternals },
	EnumName extends DefaultSchemaEnumNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
		: never = never,
> = DefaultSchemaEnumNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
	: DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
		? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
		: never;

export type CompositeTypes<
	PublicCompositeTypeNameOrOptions extends
		| keyof DefaultSchema["CompositeTypes"]
		| { schema: keyof DatabaseWithoutInternals },
	CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
		: never = never,
> = PublicCompositeTypeNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals;
}
	? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
	: PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
		? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
		: never;

export const Constants = {
	public: {
		Enums: {},
	},
} as const;
