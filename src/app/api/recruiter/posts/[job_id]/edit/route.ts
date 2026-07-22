import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getJobById } from "@/services/job.service";
import { getRequirementsByJobId } from "@/services/job-requirement.service";
import { getRecruiterByUserId } from "@/services/recruiter.service";

function parsePositiveInteger(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ job_id: string }> }
) {
  try {
    const supabase = await createClient();
    const { job_id } = await params;

    // Validate user session
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const jobId = parsePositiveInteger(job_id);
    if (jobId === null) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    const recruiter = await getRecruiterByUserId(user.id);
    if (!recruiter) {
      return NextResponse.json({ error: "Recruiter not found" }, { status: 404 });
    }

    // Fetch basic job details
    const job = await getJobById(jobId);
    if (!job || job.recruiter_id !== recruiter.recruiter_id) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    // Fetch requirements
    const requirements = await getRequirementsByJobId(jobId);

    return NextResponse.json({
      job,
      requirements: requirements || [],
    });
  } catch (err: unknown) {
    console.error("Error fetching job edit data:", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
