"use server";

import { getJobById, updateJob } from "@/services/job.service";
import { getCurrentRecruiter } from "@/services";
import {
  createJobRequirement,
  updateJobRequirement,
  deleteJobRequirement,
  getRequirementsByJobId
} from "@/services/job-requirement.service";
import type { Job, JobRequirement } from "@/types";

type EditableJobUpdate = Pick<
  Job,
  | "job_title"
  | "job_description"
  | "job_location"
  | "job_type"
  | "job_mode"
  | "job_industry"
  | "salary_range"
  | "job_status"
>;

type JobRequirementInput = {
  job_requirement_id?: number;
  type: JobRequirement["type"];
  requirement: string;
  weightage: number;
};

const EDITABLE_JOB_FIELDS = new Set<string>([
  "job_title",
  "job_description",
  "job_location",
  "job_type",
  "job_mode",
  "job_industry",
  "salary_range",
  "job_status",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

function isJobStatus(value: unknown): value is NonNullable<Job["job_status"]> {
  return value === "draft" || value === "open" || value === "closed" || value === "deleted";
}

function isRequirementType(value: unknown): value is JobRequirement["type"] {
  return value === "skill" || value === "experience" || value === "education";
}

function parseJobUpdate(value: unknown): EditableJobUpdate | null {
  if (!isRecord(value) || !Object.keys(value).every((key) => EDITABLE_JOB_FIELDS.has(key))) {
    return null;
  }

  if (
    typeof value.job_title !== "string" ||
    !isNullableString(value.job_description) ||
    !isNullableString(value.job_location) ||
    !isNullableString(value.job_type) ||
    !isNullableString(value.job_mode) ||
    !isNullableString(value.job_industry) ||
    !isNullableString(value.salary_range) ||
    (value.job_status !== null && !isJobStatus(value.job_status))
  ) {
    return null;
  }

  return {
    job_title: value.job_title,
    job_description: value.job_description,
    job_location: value.job_location,
    job_type: value.job_type,
    job_mode: value.job_mode,
    job_industry: value.job_industry,
    salary_range: value.salary_range,
    job_status: value.job_status,
  };
}

function isJobRequirementInput(value: unknown): value is JobRequirementInput {
  if (!isRecord(value)) return false;

  return (
    (value.job_requirement_id === undefined ||
      (typeof value.job_requirement_id === "number" &&
        Number.isInteger(value.job_requirement_id) &&
        value.job_requirement_id > 0)) &&
    isRequirementType(value.type) &&
    typeof value.requirement === "string" &&
    value.requirement.trim().length > 0 &&
    typeof value.weightage === "number" &&
    Number.isFinite(value.weightage) &&
    value.weightage >= 1 &&
    value.weightage <= 10
  );
}

function parseRequirements(value: unknown): JobRequirementInput[] | null {
  if (!Array.isArray(value) || !value.every(isJobRequirementInput)) return null;
  return value;
}

export async function updateJobAction(
  jobId: number,
  updates: unknown,
  requirements: unknown = []
) {
  if (!Number.isInteger(jobId) || jobId <= 0) {
    return { success: false, error: "Invalid job ID." };
  }

  const parsedUpdates = parseJobUpdate(updates);
  const parsedRequirements = parseRequirements(requirements);
  if (!parsedUpdates || !parsedRequirements) {
    return { success: false, error: "Invalid job update payload." };
  }

  const user = await getCurrentRecruiter();
  if (!user) return { success: false, error: "Unauthorized recruiter." };

  const existingJob = await getJobById(jobId);
  if (
    !existingJob ||
    !user.recruiter ||
    existingJob.recruiter_id !== user.recruiter.recruiter_id
  ) {
    return { success: false, error: "Job not found or unauthorized." };
  }

  // Update job details
  const updated = await updateJob(jobId, parsedUpdates);

  if (!updated) {
    return { success: false, error: "Failed to update job." };
  }

  // Handle requirements update
  try {
    // Fetch existing requirements
    const existingRequirements = await getRequirementsByJobId(jobId);
    const existingIds = new Set(existingRequirements.map(r => r.job_requirement_id));
    const newRequirementIds = new Set<number>();
    for (const requirement of parsedRequirements) {
      if (requirement.job_requirement_id !== undefined) {
        newRequirementIds.add(requirement.job_requirement_id);
      }
    }

    // Delete requirements that are no longer in the list
    for (const existing of existingRequirements) {
      if (!newRequirementIds.has(existing.job_requirement_id)) {
        await deleteJobRequirement(existing.job_requirement_id);
      }
    }

    // Update existing or create new requirements
    for (const req of parsedRequirements) {
      if (req.job_requirement_id && existingIds.has(req.job_requirement_id)) {
        // Update existing requirement
        await updateJobRequirement(req.job_requirement_id, {
          requirement: req.requirement,
          type: req.type,
          weightage: req.weightage,
        });
      } else {
        // Create new requirement
        await createJobRequirement({
          job_id: jobId,
          requirement: req.requirement,
          type: req.type,
          weightage: req.weightage,
        });
      }
    }
  } catch (error) {
    console.error("Error updating requirements:", error);
    return { success: false, error: "Failed to update job requirements." };
  }

  return { success: true };
}
