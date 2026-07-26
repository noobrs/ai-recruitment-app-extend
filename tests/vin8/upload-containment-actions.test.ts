import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getAuthenticatedJobSeeker: vi.fn(),
  markResumeAsDeleted: vi.fn(),
  setAsProfileResume: vi.fn(),
  updateJobSeeker: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));
vi.mock("@/services/auth.service", () => ({
  getAuthenticatedJobSeeker: mocks.getAuthenticatedJobSeeker,
}));
vi.mock("@/services/resume.service", () => ({
  markResumeAsDeleted: mocks.markResumeAsDeleted,
  setAsProfileResume: mocks.setAsProfileResume,
}));
vi.mock("@/services/jobseeker.service", () => ({
  updateJobSeeker: mocks.updateJobSeeker,
}));
vi.mock("@/services/user.service", () => ({
  updateUser: mocks.updateUser,
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import {
  deleteProfilePictureAction,
  uploadProfilePictureAction,
} from "@/app/actions/profile-picture.actions";
import { saveResumeToDatabase } from "@/app/actions/resume.actions";
import { uploadResumeToProfile } from "@/app/jobseeker/profile/actions";

const resumeUnavailable =
  "Resume uploads are temporarily unavailable while secure processing is being migrated.";

describe("VIN-8 privileged upload containment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns an unavailable result for both profile-picture mutations", async () => {
    await expect(uploadProfilePictureAction(new FormData())).resolves.toEqual({
      error:
        "Profile picture changes are temporarily unavailable while private storage is being migrated.",
    });
    await expect(deleteProfilePictureAction()).resolves.toEqual({
      error:
        "Profile picture changes are temporarily unavailable while private storage is being migrated.",
    });
  });

  it("rejects resume persistence before authentication, database, or Storage I/O", async () => {
    const file = new File(["synthetic resume"], "resume.pdf", {
      type: "application/pdf",
    });

    await expect(
      saveResumeToDatabase(
        file,
        {
          candidate: {
            name: null,
            email: null,
            phone: null,
            location: null,
          },
          skills: [],
          experience: [],
          education: [],
          certifications: [],
          activities: [],
        },
        false,
        null
      )
    ).rejects.toThrow(resumeUnavailable);

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.getAuthenticatedJobSeeker).not.toHaveBeenCalled();
    expect(mocks.markResumeAsDeleted).not.toHaveBeenCalled();
  });

  it("rejects profile resume extraction before provider or profile-service I/O", async () => {
    await expect(uploadResumeToProfile(new FormData())).rejects.toThrow(
      resumeUnavailable
    );

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.setAsProfileResume).not.toHaveBeenCalled();
    expect(mocks.updateJobSeeker).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
});
