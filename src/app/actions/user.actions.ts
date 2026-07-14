"use server";

import { getUserWithRoleStatus } from "@/services/user.service";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient, protectRoute } from "@/utils/supabase/server";
import { getErrorMessage } from "@/utils/utils";
import { User } from "@supabase/supabase-js";
import { publicConfig } from "@/config/public";

/*
* Google SSO Action
*/
export const googleSignInAction = async () => {
    const supabase = await createClient();
    const base = publicConfig.siteOrigin;

    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
            redirectTo: `${base}/api/auth/callback`,
            queryParams: {
                access_type: "offline",
                prompt: "consent",
            },
        },
    });

    if (error) return { error: error.message };
    if (data.url) return { url: data.url };
    return { error: "Failed to initiate Google sign in" };
};

/*
* Register Action
*/
export async function registerAction(formData: FormData) {
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");

    const origin = publicConfig.siteOrigin;

    // Validation: Check if passwords match
    if (password !== confirmPassword) {
        return { errorMessage: "Passwords do not match" };
    }

    // Validation: Check password strength (minimum 8 characters)
    if (password.length < 8) {
        return { errorMessage: "Password must be at least 8 characters long" };
    }

    // Validation: Check if email is valid format
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(email)) {
        return { errorMessage: "Please enter a valid email address" };
    }

    const supabase = await createClient();

    try {
        const existing = await checkEmailExistence(email);

        // Check if user already exists
        if (existing) {
            // If email not confirmed, resend verification link
            if (!existing.email_confirmed_at) {
                const { error: resendError } = await supabase.auth.resend({
                    type: 'signup',
                    email,
                    options: { emailRedirectTo: `${origin}/auth/onboarding` },
                });

                if (resendError) {
                    return { errorMessage: 'Failed to resend verification link. Try again later.' };
                }

                // Tell user to check their email again
                return { redirectTo: (`/auth/verify?email=${encodeURIComponent(email)}`) };
            } else {
                // Already verified
                return { errorMessage: 'This email is already registered. Please login instead.' };
            }
        }

        // Register new user with Supabase Auth
        const { data: authData } = await supabase.auth.signUp({
            email,
            password,
            options: {
                emailRedirectTo: `${origin}/auth/onboarding`,
            }
        });

        if (!authData.user) {
            return { errorMessage: "Registration failed. Please try again." };
        }

    } catch (error) {
        console.error('Registration error:', error);
        return { errorMessage: "An unexpected error occurred. Please try again." };
    }

    // Redirect to verification page via page route (displays UI)
    return { redirectTo: (`/auth/verify?email=${encodeURIComponent(email)}`) };
}

/*
* Log In Action
*/
export async function loginAction(formData: FormData) {
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");

    const supabase = await createClient();

    const { error, data } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
        return { errorMessage: error.message, role: null, status: null };
    }

    // Get user role and status from database
    if (data.user) {
        const { role, status } = await getUserWithRoleStatus(data.user.id) ?? { role: null, status: null };

        return {
            errorMessage: null,
            role: role || null,
            status: status || null
        };
    }

    return { errorMessage: null, role: null, status: null };
}

/*
* Forgot Password Action
*/
export async function forgotPasswordAction(formData: FormData) {
    const email = String(formData.get("email") ?? "");

    // Validation: Check if email is valid format
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(email)) {
        return { errorMessage: "Please enter a valid email address" };
    }

    // Database record validation needed
    const existingUser = await checkEmailExistence(email);
    if (!existingUser) {
        return { errorMessage: "Failed to send password reset link with this email" };
    }

    const supabase = await createClient();

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email);

    if (resetError) {
        return { errorMessage: resetError.message };
    }

    return { errorMessage: null };
}

/*
* Reset Password Action
*/
export async function resetPasswordAction(formData: FormData) {
    const password = String(formData.get("password") ?? "");

    // Validation: Check password strength (minimum 8 characters)
    if (password.length < 8) {
        return { errorMessage: "Password must be at least 8 characters long" };
    }

    const supabase = await createClient();

    // Get current user before update
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
        return { errorMessage: "No authenticated user found" };
    }

    // Update the user's password
    const { error } = await supabase.auth.updateUser({
        password: password,
        data: {
            reset_password: false,
        },
    });

    if (error) {
        return { errorMessage: error.message };
    }

    // Sign out the user after password reset for security
    await supabase.auth.signOut();

    return { errorMessage: null };
}

/*
* Change Password Action (for authenticated users)
*/
export async function changePasswordAction(formData: FormData) {
    const currentPassword = String(formData.get("currentPassword") ?? "");
    const newPassword = String(formData.get("newPassword") ?? "");

    // Validation: Check if current password is provided
    if (!currentPassword) {
        return { errorMessage: "Current password is required" };
    }

    // Validation: Check password strength (minimum 8 characters)
    if (newPassword.length < 8) {
        return { errorMessage: "New password must be at least 8 characters long" };
    }

    // Validation: Check if new password is different from current
    if (currentPassword === newPassword) {
        return { errorMessage: "New password must be different from current password" };
    }

    const supabase = await createClient();

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();

    if (!user || !user.email) {
        return { errorMessage: "No authenticated user found" };
    }

    // Verify current password by attempting to sign in
    try {
        const { error: signInError } = await supabase.auth.signInWithPassword({
            email: user.email,
            password: currentPassword,
        });

        if (signInError) {
            return { errorMessage: "Current password is incorrect" };
        }
    } catch {
        return { errorMessage: "Failed to verify current password" };
    }

    // Update the user's password
    const { error } = await supabase.auth.updateUser({
        password: newPassword,
    });

    if (error) {
        return { errorMessage: error.message };
    }

    // Sign out the user after password change for security
    await supabase.auth.signOut();

    return { errorMessage: null };
}

/*
* Sign Out Action
*/
export const signOutAction = async () => {
    try {
        await protectRoute();

        const { auth } = await createClient();

        const { error } = await auth.signOut();

        if (error) throw error;

        return { errorMessage: null };
    } catch (error) {
        return { errorMessage: getErrorMessage(error) };
    }
};

/*
* Check Email Existence Helper Function
*/
async function checkEmailExistence(email: string): Promise<User | null> {
    const supabaseAdmin = createAdminClient();
    const { data } = await supabaseAdmin.auth.admin.listUsers();
    const existing = data.users.find(u => u.email?.toLowerCase() === email.toLowerCase());
    return existing || null;
}
