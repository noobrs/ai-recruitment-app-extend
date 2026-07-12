// Export all jobseeker profile components for easy imports
export { default as ProfilePicture } from '@/components/shared/profile/ProfilePicture';
export { default as ProfileEditActions } from '@/components/shared/profile/ProfileEditActions';
export { default as ProfileBasicInfo } from './ProfileBasicInfo';
export { default as ProfileAboutSection } from './ProfileAboutSection';
export { default as ProfileHeader } from './ProfileHeader';

export { default as ResumeSkills } from './ResumeSkills';
export { default as ResumeExperience } from './ResumeExperience';
export { default as ResumeEducation } from './ResumeEducation';
export { default as ProfileResumeCard } from './ProfileResumeCard';

export { default as ResumeDropdown } from './ResumeDropdown';

export { default as MyActivities } from './MyActivitiesCard';

// Preserve the profile barrel's public type aliases using the API contract.
export type {
    ExperienceOut as Experience,
    EducationOut as Education,
} from '@/types/fastapi.types';
