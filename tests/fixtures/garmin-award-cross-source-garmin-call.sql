select set_config('request.jwt.claim.role','service_role',false);
select public.reserve_garmin_activity_award(
 '11111111-1111-4111-8111-111111111111','ci-garmin-cross-source-race');