'use server';

import { createClient } from '@/utils/supabase/server';
import { ResumeData, EducationOut, ExperienceOut } from '@/types/fastapi.types';
import type { Resume } from '@/types';
import { getAuthenticatedJobSeeker } from '@/services/auth.service';
import {
    markResumeAsDeleted,
} from '@/services/resume.service';

/**
 * Filter out empty or whitespace-only skills
 */
function filterEmptySkills(skills: string[]): string[] {
    return skills.filter(skill => skill && skill.trim().length > 0);
}

/**
 * Check if an experience entry is empty (all fields are null or empty)
 */
function isExperienceEmpty(exp: ExperienceOut): boolean {
    return !exp.job_title?.trim() &&
        !exp.company?.trim() &&
        !exp.location?.trim() &&
        !exp.start_date?.trim() &&
        !exp.end_date?.trim() &&
        !exp.description?.trim();
}

/**
 * Filter out empty experience entries
 */
function filterEmptyExperiences(experiences: ExperienceOut[]): ExperienceOut[] {
    return experiences.filter(exp => !isExperienceEmpty(exp));
}

/**
 * Check if an education entry is empty (all fields are null or empty)
 */
function isEducationEmpty(edu: EducationOut): boolean {
    return !edu.degree?.trim() &&
        !edu.institution?.trim() &&
        !edu.location?.trim() &&
        !edu.start_date?.trim() &&
        !edu.end_date?.trim() &&
        !edu.description?.trim();
}

/**
 * Filter out empty education entries
 */
function filterEmptyEducation(education: EducationOut[]): EducationOut[] {
    return education.filter(edu => !isEducationEmpty(edu));
}

/**
 * Delete resume by updating its status to 'deleted'
 * 
 * @param resumeId - The resume ID to delete
 * @returns Success status
 */
export async function deleteResume(resumeId: number) {
    try {
        const jobSeekerId = await getAuthenticatedJobSeeker();
        await markResumeAsDeleted(resumeId, jobSeekerId);

        return {
            success: true,
            message: 'Resume deleted successfully'
        };
    } catch (error) {
        console.error('Error deleting resume:', error);
        throw error;
    }
}

/**
 * Save resume to database and storage
 * This is called after the user confirms they want to save the extracted resume
 * 
 * @param file - The resume file to upload
 * @param extractedData - The extracted resume data from FastAPI
 * @param isProfile - Whether this should be set as the profile resume
 * @param redactedFileUrl - Optional signed URL of the redacted resume from FastAPI
 * @returns The created resume record
 */
export async function saveResumeToDatabase(
    file: File,
    extractedData: ResumeData,
    isProfile: boolean = false,
    redactedFileUrl?: string | null
): Promise<{ success: true; resume: Resume }> {
    void file;
    void extractedData;
    void isProfile;
    void redactedFileUrl;

    throw new Error(
        'Resume uploads are temporarily unavailable while secure processing is being migrated.'
    );
}

/**
 * Update resume skills
 * 
 * @param resumeId - The resume ID to update
 * @param skills - The updated skills array
 * @returns Success status
 */
export async function updateResumeSkills(resumeId: number, skills: string[]) {
    try {
        const supabase = await createClient();
        const jobSeekerId = await getAuthenticatedJobSeeker();

        // Verify ownership
        const { data: resume } = await supabase
            .from('resume')
            .select('job_seeker_id')
            .eq('resume_id', resumeId)
            .single();

        if (!resume || resume.job_seeker_id !== jobSeekerId) {
            throw new Error('Unauthorized');
        }

        // Filter out empty skills before saving
        const filteredSkills = filterEmptySkills(skills);

        const { error } = await supabase
            .from('resume')
            .update({ extracted_skills: JSON.stringify(filteredSkills) })
            .eq('resume_id', resumeId);

        if (error) throw error;

        return {
            success: true,
            message: 'Skills updated successfully'
        };
    } catch (error) {
        console.error('Error updating resume skills:', error);
        throw error;
    }
}

/**
 * Update resume experience
 * 
 * @param resumeId - The resume ID to update
 * @param experiences - The updated experiences array
 * @returns Success status
 */
export async function updateResumeExperience(resumeId: number, experiences: ExperienceOut[]) {
    try {
        const supabase = await createClient();
        const jobSeekerId = await getAuthenticatedJobSeeker();

        // Verify ownership
        const { data: resume } = await supabase
            .from('resume')
            .select('job_seeker_id')
            .eq('resume_id', resumeId)
            .single();

        if (!resume || resume.job_seeker_id !== jobSeekerId) {
            throw new Error('Unauthorized');
        }

        // Filter out empty experience entries before saving
        const filteredExperiences = filterEmptyExperiences(experiences);

        const { error } = await supabase
            .from('resume')
            .update({ extracted_experiences: JSON.stringify(filteredExperiences) })
            .eq('resume_id', resumeId);

        if (error) throw error;

        return {
            success: true,
            message: 'Experience updated successfully'
        };
    } catch (error) {
        console.error('Error updating resume experience:', error);
        throw error;
    }
}

/**
 * Update resume education
 * 
 * @param resumeId - The resume ID to update
 * @param education - The updated education array
 * @returns Success status
 */
export async function updateResumeEducation(resumeId: number, education: EducationOut[]) {
    try {
        const supabase = await createClient();
        const jobSeekerId = await getAuthenticatedJobSeeker();

        // Verify ownership
        const { data: resume } = await supabase
            .from('resume')
            .select('job_seeker_id')
            .eq('resume_id', resumeId)
            .single();

        if (!resume || resume.job_seeker_id !== jobSeekerId) {
            throw new Error('Unauthorized');
        }

        // Filter out empty education entries before saving
        const filteredEducation = filterEmptyEducation(education);

        const { error } = await supabase
            .from('resume')
            .update({ extracted_education: JSON.stringify(filteredEducation) })
            .eq('resume_id', resumeId);

        if (error) throw error;

        return {
            success: true,
            message: 'Education updated successfully'
        };
    } catch (error) {
        console.error('Error updating resume education:', error);
        throw error;
    }
}
