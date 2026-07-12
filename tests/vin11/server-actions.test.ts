import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  protectRoute: vi.fn(),
  getUserWithRoleStatus: vi.fn(),
  getUserById: vi.fn(),
  getCurrentRecruiter: vi.fn(),
  createJob: vi.fn(),
  getJobById: vi.fn(),
  updateJob: vi.fn(),
  createMultipleRequirements: vi.fn(),
  createJobRequirement: vi.fn(),
  updateJobRequirement: vi.fn(),
  deleteJobRequirement: vi.fn(),
  getRequirementsByJobId: vi.fn(),
  getAuthenticatedJobSeeker: vi.fn(),
  hasActiveApplication: vi.fn(),
  verifyResumeOwnership: vi.fn(),
  saveResumeToDatabase: vi.fn(),
  getRecruiterById: vi.fn(),
  getCompanyById: vi.fn(),
  notifyJobApplicationSubmitted: vi.fn(),
  notifyNewApplicationReceived: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: mocks.createAdminClient,
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
  protectRoute: mocks.protectRoute,
}));

vi.mock("@/utils/utils", () => ({
  getErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : "Unknown error",
}));

vi.mock("@/services/user.service", () => ({
  getUserWithRoleStatus: mocks.getUserWithRoleStatus,
  getUserById: mocks.getUserById,
}));

vi.mock("@/services", () => ({
  getCurrentRecruiter: mocks.getCurrentRecruiter,
}));

vi.mock("@/services/job.service", () => ({
  createJob: mocks.createJob,
  getJobById: mocks.getJobById,
  updateJob: mocks.updateJob,
}));

vi.mock("@/services/job-requirement.service", () => ({
  createMultipleRequirements: mocks.createMultipleRequirements,
  createJobRequirement: mocks.createJobRequirement,
  updateJobRequirement: mocks.updateJobRequirement,
  deleteJobRequirement: mocks.deleteJobRequirement,
  getRequirementsByJobId: mocks.getRequirementsByJobId,
}));

vi.mock("@/services/auth.service", () => ({
  getAuthenticatedJobSeeker: mocks.getAuthenticatedJobSeeker,
}));

vi.mock("@/services/application.service", () => ({
  hasActiveApplication: mocks.hasActiveApplication,
}));

vi.mock("@/services/resume.service", () => ({
  verifyResumeOwnership: mocks.verifyResumeOwnership,
}));

vi.mock("@/app/actions/resume.actions", () => ({
  saveResumeToDatabase: mocks.saveResumeToDatabase,
}));

vi.mock("@/services/recruiter.service", () => ({
  getRecruiterById: mocks.getRecruiterById,
}));

vi.mock("@/services/company.service", () => ({
  getCompanyById: mocks.getCompanyById,
}));

vi.mock("@/utils/notification-helper", () => ({
  notifyJobApplicationSubmitted: mocks.notifyJobApplicationSubmitted,
  notifyNewApplicationReceived: mocks.notifyNewApplicationReceived,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { registerAction } from "@/app/actions/user.actions";
import { createJobAction } from "@/app/recruiter/posts/create/actions";
import { updateJobAction } from "@/app/recruiter/posts/[job_id]/edit/actions";
import { submitApplication } from "@/app/jobseeker/jobs/apply/[job_id]/actions";

const validJobUpdate = {
  job_title: "Platform Engineer",
  job_description: "Build reliable hiring workflows",
  job_location: "Kuala Lumpur",
  job_type: "Full-Time",
  job_mode: "Hybrid",
  job_industry: "Technology",
  salary_range: "8000-12000",
  job_status: "open",
};

describe("VIN-11 Server Action regressions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://recruitment.example.test");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("preserves registration FormData through Supabase sign-up", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { id: "synthetic-user" } },
      error: null,
    });
    mocks.createClient.mockResolvedValue({ auth: { signUp } });
    mocks.createAdminClient.mockReturnValue({
      auth: {
        admin: {
          listUsers: vi.fn().mockResolvedValue({ data: { users: [] } }),
        },
      },
    });

    const formData = new FormData();
    formData.set("email", "candidate@example.test");
    formData.set("password", "synthetic-password");
    formData.set("confirmPassword", "synthetic-password");

    await expect(registerAction(formData)).resolves.toEqual({
      redirectTo: "/auth/verify?email=candidate%40example.test",
    });
    expect(signUp).toHaveBeenCalledWith({
      email: "candidate@example.test",
      password: "synthetic-password",
      options: {
        emailRedirectTo: "https://recruitment.example.test/auth/onboarding",
      },
    });
  });

  it("rejects mismatched registration passwords before any I/O", async () => {
    const formData = new FormData();
    formData.set("email", "candidate@example.test");
    formData.set("password", "synthetic-password");
    formData.set("confirmPassword", "different-password");

    await expect(registerAction(formData)).resolves.toEqual({
      errorMessage: "Passwords do not match",
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("maps recruiter job FormData and requirements without dropping values", async () => {
    mocks.getCurrentRecruiter.mockResolvedValue({
      recruiter: { recruiter_id: 17 },
    });
    mocks.createJob.mockResolvedValue({ job_id: 42 });
    mocks.createMultipleRequirements.mockResolvedValue(undefined);

    const formData = new FormData();
    formData.set("job_title", "Platform Engineer");
    formData.set("job_description", "Build reliable hiring workflows");
    formData.set("job_location", "Kuala Lumpur");
    formData.set("job_type", "full-time");
    formData.set("job_mode", "hybrid");
    formData.set("job_industry", "technology");
    formData.set("salary_range", "8000-12000");
    formData.set(
      "requirements",
      JSON.stringify([
        { requirement: "TypeScript", type: "skill", weightage: 7 },
      ])
    );

    await expect(createJobAction(formData)).resolves.toEqual({ success: true });
    expect(mocks.createJob).toHaveBeenCalledWith({
      recruiter_id: 17,
      job_title: "Platform Engineer",
      job_description: "Build reliable hiring workflows",
      job_location: "Kuala Lumpur",
      job_type: "full-time",
      job_mode: "hybrid",
      job_industry: "technology",
      salary_range: "8000-12000",
      job_status: "open",
    });
    expect(mocks.createMultipleRequirements).toHaveBeenCalledWith([
      {
        job_id: 42,
        requirement: "TypeScript",
        type: "skill",
        weightage: 0.7,
      },
    ]);
  });

  it("prevents an unauthenticated recruiter from creating a job", async () => {
    mocks.getCurrentRecruiter.mockResolvedValue(null);

    await expect(createJobAction(new FormData())).resolves.toEqual({
      success: false,
      error: "Unauthorized recruiter.",
    });
    expect(mocks.createJob).not.toHaveBeenCalled();
  });

  it("rejects immutable fields injected into a recruiter job update", async () => {
    await expect(
      updateJobAction(42, { ...validJobUpdate, recruiter_id: 999 }, [])
    ).resolves.toEqual({
      success: false,
      error: "Invalid job update payload.",
    });

    expect(mocks.getCurrentRecruiter).not.toHaveBeenCalled();
    expect(mocks.updateJob).not.toHaveBeenCalled();
  });

  it("prevents a recruiter from updating another recruiter's job", async () => {
    mocks.getCurrentRecruiter.mockResolvedValue({
      recruiter: { recruiter_id: 17 },
    });
    mocks.getJobById.mockResolvedValue({ recruiter_id: 18 });

    await expect(updateJobAction(42, validJobUpdate, [])).resolves.toEqual({
      success: false,
      error: "Job not found or unauthorized.",
    });

    expect(mocks.updateJob).not.toHaveBeenCalled();
  });

  it("updates an owned recruiter job with the validated editable fields", async () => {
    mocks.getCurrentRecruiter.mockResolvedValue({
      recruiter: { recruiter_id: 17 },
    });
    mocks.getJobById.mockResolvedValue({ recruiter_id: 17 });
    mocks.updateJob.mockResolvedValue({ job_id: 42 });
    mocks.getRequirementsByJobId.mockResolvedValue([]);

    await expect(updateJobAction(42, validJobUpdate, [])).resolves.toEqual({
      success: true,
    });

    expect(mocks.updateJob).toHaveBeenCalledWith(42, validJobUpdate);
  });

  it("submits a synthetic candidate application through the existing-resume path", async () => {
    const applicationTable = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null }),
      insert: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { application_id: 99 },
        error: null,
      }),
    };
    const jobSeekerTable = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { user_id: "synthetic-jobseeker-user" },
      }),
    };
    const from = vi.fn((table: string) =>
      table === "application" ? applicationTable : jobSeekerTable
    );
    const getUser = vi.fn().mockResolvedValue({
      data: { user: { email: "candidate@example.test" } },
    });

    mocks.createClient.mockResolvedValue({ from, auth: { getUser } });
    mocks.getAuthenticatedJobSeeker.mockResolvedValue(11);
    mocks.hasActiveApplication.mockResolvedValue(false);
    mocks.verifyResumeOwnership.mockResolvedValue(undefined);
    mocks.getJobById.mockResolvedValue({
      recruiter_id: 12,
      job_title: "Platform Engineer",
    });
    mocks.getRecruiterById.mockResolvedValue({
      company_id: 13,
      user_id: "synthetic-recruiter-user",
    });
    mocks.getCompanyById.mockResolvedValue({ comp_name: "Synthetic SME" });
    mocks.getUserById
      .mockResolvedValueOnce({ first_name: "Test", last_name: "Candidate" })
      .mockResolvedValueOnce({ first_name: "Test", last_name: "Recruiter" });
    mocks.createAdminClient.mockReturnValue({
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({
            data: { user: { email: "recruiter@example.test" } },
          }),
        },
      },
    });
    mocks.notifyJobApplicationSubmitted.mockResolvedValue(undefined);
    mocks.notifyNewApplicationReceived.mockResolvedValue(undefined);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ matchScore: 80 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const formData = new FormData();
    formData.set("job_id", "42");
    formData.set("existing_resume_id", "7");

    await expect(submitApplication(formData)).resolves.toEqual({ success: true });
    expect(mocks.verifyResumeOwnership).toHaveBeenCalledWith(7, 11);
    expect(applicationTable.insert).toHaveBeenCalledWith([
      {
        job_id: 42,
        job_seeker_id: 11,
        resume_id: 7,
        match_score: null,
        status: "received",
      },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.test/api/py/rank/application/99",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }
    );
    expect(mocks.notifyJobApplicationSubmitted).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "synthetic-jobseeker-user",
        userEmail: "candidate@example.test",
        applicationId: 99,
        jobTitle: "Platform Engineer",
        companyName: "Synthetic SME",
      })
    );
    expect(mocks.notifyNewApplicationReceived).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "synthetic-recruiter-user",
        userEmail: "recruiter@example.test",
        applicationId: 99,
        jobTitle: "Platform Engineer",
        applicantName: "Test Candidate",
      })
    );
    expect(mocks.revalidatePath).toHaveBeenNthCalledWith(1, "/jobseeker/jobs");
    expect(mocks.revalidatePath).toHaveBeenNthCalledWith(
      2,
      "/jobseeker/applications"
    );
  });

  it("rejects duplicate active applications before resume or database writes", async () => {
    mocks.createClient.mockResolvedValue({});
    mocks.getAuthenticatedJobSeeker.mockResolvedValue(11);
    mocks.hasActiveApplication.mockResolvedValue(true);

    const formData = new FormData();
    formData.set("job_id", "42");
    formData.set("existing_resume_id", "7");

    await expect(submitApplication(formData)).rejects.toThrow(
      "You already have an active application for this job."
    );
    expect(mocks.verifyResumeOwnership).not.toHaveBeenCalled();
  });
});
