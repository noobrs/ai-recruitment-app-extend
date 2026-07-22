"use server";

const STORAGE_MIGRATION_MESSAGE =
  "Profile picture changes are temporarily unavailable while private storage is being migrated.";

interface UploadResult {
  success?: boolean;
  profilePictureUrl?: string;
  error?: string;
}

interface DeleteResult {
  success?: boolean;
  error?: string;
}

/**
 * VIN-8 fail-closed boundary.
 *
 * The legacy implementation used a service-role client, persisted a public
 * URL, and bypassed the owner-prefix policies now required for the private
 * bucket. Keep both mutations unavailable until a session-bound stable-path
 * flow and private-object read contract are implemented and tested.
 */
export async function uploadProfilePictureAction(
  formData: FormData,
): Promise<UploadResult> {
  void formData;
  return { error: STORAGE_MIGRATION_MESSAGE };
}

export async function deleteProfilePictureAction(): Promise<DeleteResult> {
  return { error: STORAGE_MIGRATION_MESSAGE };
}
