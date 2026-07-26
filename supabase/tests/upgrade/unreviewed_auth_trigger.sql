CREATE FUNCTION public.vin8_unreviewed_auth_trigger_fixture()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  RETURN NEW;
END;
$function$;

CREATE TRIGGER z_vin8_unreviewed_auth_trigger
  AFTER UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.vin8_unreviewed_auth_trigger_fixture();
