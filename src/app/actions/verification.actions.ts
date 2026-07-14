"use server";

import { createClient } from "@/utils/supabase/server";
import { getUserStatus } from "@/services/user.service";
import { publicConfig } from "@/config/public";

/**
 * Resend verification email action
 * Invalid syntax is rejected locally. Every valid address receives the same
 * public result regardless of account or provider state.
 */
export async function resendVerificationAction(email: string) {
    try {
        // Validate email format
        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
        if (!emailRegex.test(email)) {
            return {
                success: false,
                error: "Invalid email format"
            };
        }

        const supabase = await createClient();
        const origin = publicConfig.siteOrigin;

        // Resend verification email
        // Note: Supabase will handle checking if user exists and their verification status
        await supabase.auth.resend({
            type: 'signup',
            email,
            options: {
                emailRedirectTo: `${origin}/auth/onboarding`,
            },
        });
    } catch {
        // Keep the public response identical for unknown, confirmed, and
        // rate-limited addresses and for provider failures.
    }

    return {
        success: true,
        error: null
    };
}

/**
 * Check verification status action
 * Used by the verification page to check if user has verified their email
 * Note: Email is stored in auth.users, not public.users
 */
export async function checkVerificationStatusAction(userId: string) {
    try {
        // Check user status in public.users database using service
        const userData = await getUserStatus(userId);

        if (!userData) {
            return {
                verified: false,
                status: null
            };
        }

        return {
            verified: userData.status === 'active',
            status: userData.status
        };

    } catch (error) {
        console.error('Check verification status error:', error);
        return {
            verified: false,
            status: null
        };
    }
}
