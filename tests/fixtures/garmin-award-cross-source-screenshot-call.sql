select set_config('request.jwt.claim.role','service_role',false);
select public.reserve_screenshot_activity_award(
 '11111111-1111-4111-8111-111111111111',
 '55555555-5555-4555-8555-555555555551',
 '{"activity_type":"Running","activity_date":"2020-01-03T08:00:00Z","duration_minutes":30,"distance_km":5,"distance_meters":5000,"source":"screenshot","screenshot_confirmed":true,"validation_status":"user_confirmed","notes":"synthetic cross-source race"}'::jsonb);