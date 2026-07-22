'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/utils/supabase/server';

type OnboardingData = {
    role: 'jobseeker' | 'recruiter';
    firstName: string;
    lastName: string;
    location?: string;
    aboutMe?: string;
};

/**
 * Complete user onboarding
 * Public onboarding is candidate-only until protected staff provisioning exists.
 */
export async function completeOnboarding(data: OnboardingData) {
    if (!data || data.role !== 'jobseeker') {
        return {
            success: false,
            error: 'Recruiter access requires protected administrator provisioning.',
        };
    }

    const firstName = typeof data.firstName === 'string' ? data.firstName.trim() : '';
    const lastName = typeof data.lastName === 'string' ? data.lastName.trim() : '';

    if (!firstName || !lastName) {
        return {
            success: false,
            error: 'First name and last name are required',
        };
    }

    try {
        const supabase = await createClient();

        // Get current user
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
            return {
                success: false,
                error: 'Unauthorized',
            };
        }

        // Create the role-specific row before activation so a failed upsert
        // cannot strand an active user without a retryable candidate profile.
        const { error: jobSeekerError } = await supabase
            .from('job_seeker')
            .upsert(
                {
                    user_id: user.id,
                    location: data.location?.trim() || null,
                    about_me: data.aboutMe?.trim() || null,
                },
                {
                    onConflict: 'user_id',
                }
            );

        if (jobSeekerError) {
            return {
                success: false,
                error: 'Failed to create job seeker profile',
            };
        }

        // Use the authenticated user's RLS-bound client and fix the public role.
        const { data: updatedUser, error: userError } = await supabase
            .from('users')
            .update({
                role: 'jobseeker',
                first_name: firstName,
                last_name: lastName,
                status: 'active',
                updated_at: new Date().toISOString(),
            })
            .eq('id', user.id)
            .select('id')
            .maybeSingle();

        if (userError || !updatedUser) {
            return {
                success: false,
                error: 'Failed to update user profile',
            };
        }

        revalidatePath('/auth/onboarding');
        return { success: true };
    } catch {
        return {
            success: false,
            error: 'An unexpected error occurred',
        };
    }
}
