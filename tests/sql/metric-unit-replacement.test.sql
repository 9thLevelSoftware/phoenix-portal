\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
  owner uuid := gen_random_uuid(); session_id uuid := gen_random_uuid(); exercise_id uuid := gen_random_uuid();
  set_id uuid := gen_random_uuid(); rep_id uuid := gen_random_uuid(); token uuid := gen_random_uuid();
  exercises jsonb; sets jsonb; reps jsonb; samples jsonb;
BEGIN
  INSERT INTO auth.users(id) VALUES (owner);
  INSERT INTO public.workout_sessions(id,user_id,child_write_token,client_updated_at,started_at)
    VALUES(session_id,owner,token,'2026-01-02','2026-01-01');
  exercises := jsonb_build_array(jsonb_build_object('id',exercise_id,'session_id',session_id,'user_id',owner,'order_index',1,'name','Row'));
  sets := jsonb_build_array(jsonb_build_object('id',set_id,'exercise_id',exercise_id,'user_id',owner,'set_number',1));
  reps := jsonb_build_array(jsonb_build_object('id',rep_id,'user_id',owner,'set_id',set_id,'rep_number',1,'power_method','PAIRED_CABLE_WORK_V1','power_watts',110,'peak_power_watts',150,'mean_velocity_mps',0.2,'mean_force_n',12,'left_force_avg',4,'right_force_avg',8,'metric_unit_version',2));
  -- Deliberately reverse the timestamps. Versions belong to samples, not sets.
  SELECT jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'user_id',owner,'set_id',set_id,'timestamp_ms',t,
    'velocity_mps',t*0.1,'force_n',CASE WHEN t=1 THEN NULL ELSE t END) || CASE WHEN t=3 THEN '{}'::jsonb ELSE jsonb_build_object('metric_unit_version',t) END ORDER BY t DESC)
    INTO samples FROM generate_series(1,3) t;
  PERFORM public.replace_session_children_checked(owner,ARRAY[session_id],exercises,sets,reps,samples,NULL,
    jsonb_build_array(jsonb_build_object('id',session_id,'client_updated_at','2026-01-02','completed_at','2026-01-02')),token);
  ASSERT (SELECT completed_at='2026-01-02' FROM public.workout_sessions w WHERE w.id=session_id), 'completion lost';
  ASSERT (SELECT metric_unit_versions FROM public.set_telemetry t WHERE t.user_id=owner) IS NOT DISTINCT FROM ARRAY[1,2,NULL]::smallint[], 'misaligned sample versions';
  ASSERT (SELECT array_agg(metric_unit_version ORDER BY timestamp_ms) FROM public.telemetry_points WHERE user_id=owner) IS NOT DISTINCT FROM ARRAY[1,2,NULL]::smallint[], 'view differs from storage';
  ASSERT public.export_rep_telemetry_page(owner, NULL, 1000)->0->>'metric_unit_version' = '1', 'GDPR export lost sample marker';
  -- An old mobile graph regenerates set/rep/sample IDs. Preserve known metric groups,
  -- not the incoming raw 999s. The unknown sample remains writable and unknown.
  set_id := gen_random_uuid(); sets := jsonb_set(sets,'{0,id}',to_jsonb(set_id));
  reps := jsonb_build_array(((reps->0) - 'metric_unit_version' - 'power_method' - 'power_watts' - 'peak_power_watts') || jsonb_build_object('id',gen_random_uuid(),'set_id',set_id,'mean_velocity_mps',999,'mean_force_n',999,'peak_force_n',999,'left_force_avg',999,'right_force_avg',999));
  SELECT jsonb_agg((s-'metric_unit_version') || jsonb_build_object('id',gen_random_uuid(),'set_id',set_id,'velocity_mps',999,'force_n',999)) INTO samples FROM jsonb_array_elements(samples) s;
  PERFORM public.replace_session_children_checked(owner,ARRAY[session_id],exercises,sets,reps,samples,NULL,'[]',token);
  ASSERT (SELECT (mean_velocity_mps,metric_unit_version) IS NOT DISTINCT FROM (0.2,2::smallint) FROM public.rep_summaries WHERE user_id=owner), 'regenerated rep lost provenance';
  ASSERT EXISTS (SELECT FROM public.rep_summaries WHERE user_id=owner AND power_method='PAIRED_CABLE_WORK_V1' AND power_watts=110 AND peak_power_watts=150), 'unmarked retry erased known rep watts';
  ASSERT EXISTS (SELECT FROM public.rep_summaries WHERE user_id=owner AND mean_force_n=12 AND peak_force_n IS NULL AND left_force_avg=4 AND right_force_avg=8), 'rep force group changed';
  ASSERT (SELECT array_agg(force_n ORDER BY timestamp_ms) FROM public.rep_telemetry WHERE user_id=owner) IS NOT DISTINCT FROM ARRAY[NULL,2,999]::numeric[], 'nullable sample force changed';
  ASSERT (SELECT array_agg(velocity_mps ORDER BY timestamp_ms) FROM public.rep_telemetry WHERE user_id=owner) IS NOT DISTINCT FROM ARRAY[0.1,0.2,999], 'unmarked retry corrupted samples';
  ASSERT (SELECT array_agg(metric_unit_version ORDER BY timestamp_ms) FROM public.rep_telemetry WHERE user_id=owner) IS NOT DISTINCT FROM ARRAY[1,2,NULL]::smallint[], 'retry detached versions';
  -- Moving an existing set within the same session must not detach its metrics.
  sets := jsonb_set(sets,'{0,set_number}','2');
  PERFORM public.replace_session_children_checked(owner,ARRAY[session_id],exercises,sets,reps,samples,NULL,'[]',token);
  ASSERT EXISTS (SELECT FROM public.rep_summaries WHERE user_id=owner AND metric_unit_version=2 AND mean_velocity_mps=0.2), 'renumbering detached rep metrics';
  ASSERT (SELECT array_agg(metric_unit_version ORDER BY timestamp_ms) FROM public.rep_telemetry WHERE user_id=owner) IS NOT DISTINCT FROM ARRAY[1,2,NULL]::smallint[], 'renumbering detached sample metrics';
  -- A stale completion candidate used to reject the whole graph, not just skip completion.
  BEGIN
    PERFORM public.replace_session_children_checked(owner,ARRAY[session_id],'[]','[]','[]','[]',NULL,
      jsonb_build_array(jsonb_build_object('id',session_id,'client_updated_at','2026-01-01','completed_at','2026-01-02')),token);
    RAISE EXCEPTION 'stale completion replaced the graph';
  EXCEPTION WHEN serialization_failure THEN NULL;
  END;
  -- The established no-telemetry re-link must also carry every marker.
  PERFORM public.replace_session_children_checked(owner,ARRAY[session_id],exercises,sets,reps,'[]',NULL,'[]',token);
  ASSERT (SELECT array_agg(metric_unit_version ORDER BY timestamp_ms) FROM public.rep_telemetry WHERE user_id=owner) IS NOT DISTINCT FROM ARRAY[1,2,NULL]::smallint[], 'stash lost versions';
  -- A marked replacement changes the pair atomically.
  reps := jsonb_set(reps,'{0,metric_unit_version}','1');
  PERFORM public.replace_session_children_checked(owner,ARRAY[session_id],exercises,sets,reps,'[]',NULL,'[]',token);
  ASSERT EXISTS (SELECT FROM public.rep_summaries WHERE user_id=owner AND metric_unit_version=1 AND mean_velocity_mps=999);
  BEGIN
    PERFORM public.replace_session_children_checked(owner,ARRAY[session_id],exercises,sets,reps,jsonb_set(samples,'{0,metric_unit_version}','3'),NULL,'[]',token);
    RAISE EXCEPTION 'out-of-domain sample marker accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.replace_session_children(owner,ARRAY[session_id],'[]','[]','[]','[]');
    RAISE EXCEPTION 'unchecked call on tokenized parent accepted';
  EXCEPTION WHEN serialization_failure THEN NULL;
  END;
  ASSERT (SELECT count(*) FROM public.rep_telemetry WHERE user_id=owner)=3, 'rejection damaged graph';
  BEGIN
    PERFORM public.replace_session_children_checked(owner,ARRAY[session_id],exercises,sets,jsonb_set(reps,'{0,metric_unit_version}','0'),'[]',NULL,'[]',token);
    RAISE EXCEPTION 'invalid rep marker accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- Older folded sets have no marker array, even if a new marked sample is appended.
  UPDATE public.set_telemetry t SET metric_unit_versions=NULL WHERE t.user_id=owner;
  INSERT INTO public.rep_telemetry(id,set_id,user_id,timestamp_ms,velocity_mps,metric_unit_version)
    VALUES(gen_random_uuid(),set_id,owner,4,0.4,1);
  ASSERT (SELECT array_agg(metric_unit_version ORDER BY timestamp_ms) FROM public.rep_telemetry WHERE user_id=owner)
    IS NOT DISTINCT FROM ARRAY[NULL,NULL,NULL,1]::smallint[], 'view append relabeled old samples';
  ASSERT NOT has_function_privilege('authenticated','public.replace_session_children_checked(uuid,uuid[],jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,uuid)','execute');
END $$;
ROLLBACK;
