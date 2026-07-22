CREATE POLICY vin8_unreviewed_upgrade_fixture
ON storage.objects
FOR SELECT
TO authenticated
USING (true);
