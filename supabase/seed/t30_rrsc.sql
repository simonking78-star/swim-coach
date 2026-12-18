-- T30 (timed 30-minute swim) for Redhill and Reigate, v1.0, published.
-- Run once per environment after 20261218090000_mm_distance_test.sql.
-- Inserted as draft; switched to live once the app code that captures distance is deployed.
do $$
declare club uuid := '5cfe4e20-945d-4d4a-9131-f3e02f28aafb'; pid uuid; vid uuid;
begin
  if exists (select 1 from public.mm_protocols where club_id = club and code = 'T30') then return; end if;
  insert into public.mm_protocols (club_id, code, name, determinant, kind, better, status, description)
  values (club, 'T30', 'T30 (timed 30-minute swim)', 'aerobic', 'timed', 'higher', 'draft',
          'A continuous 30-minute swim. The result is the total distance swum in 30 minutes, in metres. Further is better.')
  returning id into pid;
  insert into public.mm_protocol_versions (protocol_id, major, minor, sheet, levels, measure, intended_cycle, min_gap_days)
  values (pid, 1, 0,
    jsonb_build_object(
      'equipment', 'Pace clock, lap counters (a counter per lane or swimmer pairs counting for each other), whistle',
      'pool_setup', 'Lanes circle-swimming, no more than the lane can hold without stopping. Swimmers spread by expected pace.',
      'warm_up', 'Standard warm-up',
      'procedure', E'Push start on the coach''s signal and swim continuously for 30 minutes, freestyle unless the coach says otherwise.\nKeep an even pace; no stopping on the wall. A swimmer who has to stop rests briefly and carries on, and the clock keeps running.\nLengths are counted throughout. At 30:00 the whistle goes: finish the length you are on only if the coach counts part-lengths, otherwise stop where you are.\nRecord total metres swum (lengths × pool length, plus any part-length to the nearest 5 m if counted).',
      'script', E'"Thirty minutes, non-stop, at a pace you can hold the whole way. Count your lengths. Don''t race the first five minutes; you should be able to go a little faster in the last five."',
      'safety', 'No maximal test for a swimmer who is unwell, injured or returning from a break.',
      'recorded', 'Total distance swum in 30 minutes, in metres (one number).'),
    jsonb_build_array(jsonb_build_object('key', 'L1', 'label', 'All squads', 'stroke', 'Freestyle', 'start', 'push',
      'streams', jsonb_build_array('Academy', 'Academy Plus', 'Bronze', 'Silver', 'Gold', 'Platinum'),
      'setup', '30:00 continuous swim; total metres')),
    jsonb_build_object('unit', 'm', 'counts', 'distance', 'duration_s', 1800, 'precision', 0, 'trials', 1),
    null, 28)
  returning id into vid;
  update public.mm_protocol_versions set published_at = now() where id = vid;
end $$;
