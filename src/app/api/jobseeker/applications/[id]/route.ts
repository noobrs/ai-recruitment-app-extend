import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';

function parsePositiveInteger(value: string): number | null {
    if (!/^\d+$/.test(value)) return null;

    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(
    request: Request,
    // 1. Update the type definition to Promise
    { params }: { params: Promise<{ id: string }> }
) {
    // 2. Await the params to get the ID
    const { id } = await params;

    const supabase = await createClient();

    try {
        // 1️⃣ Authenticate user
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // 2️⃣ Get job seeker ID
        const { data: jobSeeker, error: seekerError } = await supabase
            .from('job_seeker')
            .select('job_seeker_id')
            .eq('user_id', user.id)
            .single();

        if (seekerError || !jobSeeker) {
            return NextResponse.json({ error: 'Jobseeker profile not found' }, { status: 404 });
        }

        const applicationId = parsePositiveInteger(id);
        if (applicationId === null) {
            return NextResponse.json({ error: 'Application not found' }, { status: 404 });
        }

        // 3️⃣ Fetch application with all related details
        const { data: application, error: appError } = await supabase
            .from('application')
            .select(`
                application_id,
                job_id,
                status,
                created_at,
                job:job_id!inner (
                    job_id,
                    job_title,
                    recruiter:recruiter_id!inner (
                        recruiter_id,
                        company:company_id!inner (
                            company_id,
                            comp_name,
                            comp_logo_path
                        )
                    )
                ),
                resume:resume_id (
                    resume_id,
                    original_file_path
                )
            `)
            .eq('application_id', applicationId)
            .eq('job_seeker_id', jobSeeker.job_seeker_id)
            .single();

        if (appError) {
            console.error('Error fetching application:', appError);
            return NextResponse.json({ error: 'Application not found' }, { status: 404 });
        }

        // 4️⃣ Format the response
        const job = application.job;
        const recruiter = job?.recruiter;
        const company = recruiter?.company;
        const resume = application.resume;

        const formattedApplication = {
            applicationId: application.application_id,
            status: application.status,
            appliedDate: new Date(application.created_at).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            }),
            job: {
                jobId: job?.job_id,
                title: job?.job_title || 'Untitled Job',
            },
            company: {
                companyId: company?.company_id,
                name: company?.comp_name || 'Unknown Company',
                logo: company?.comp_logo_path && process.env.NEXT_PUBLIC_SUPABASE_URL
                    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${company.comp_logo_path}`
                    : '/default-company.png',
            },
            resume: resume ? {
                resumeId: resume.resume_id,
                filePath: resume.original_file_path,
            } : null,
        };

        return NextResponse.json({ application: formattedApplication }, { status: 200 });

    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error('Error in application detail API:', message);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
