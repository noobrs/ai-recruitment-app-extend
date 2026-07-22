import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/types/database.types'
import type { UserRole, UserStatus } from '@/types'
import { publicConfig } from '@/config/public'

function redirectToCanonicalSite(pathname: string) {
    return NextResponse.redirect(new URL(pathname, publicConfig.siteOrigin))
}

export async function updateSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    })

    const supabase = createServerClient<Database>(
        publicConfig.supabaseUrl,
        publicConfig.supabaseAnonKey,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                    supabaseResponse = NextResponse.next({
                        request,
                    })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    )
                },
            },
        }
    )
    const pathname = request.nextUrl.pathname
    // --- Fast exits for assets & public infrastructure ---
    if (
        pathname.startsWith('/_next') ||
        pathname.startsWith('/api/') ||                    // keep API free (adjust if needed)
        pathname === '/favicon.ico' ||
        pathname === '/robots.txt' ||
        pathname.endsWith('.png') ||
        pathname.endsWith('.jpg') ||
        pathname.endsWith('.svg') ||
        pathname.endsWith('.css') ||
        pathname.endsWith('.js')
    ) {
        return supabaseResponse
    }

    const isJobSeekerRoute = pathname.startsWith('/jobseeker')
    const isRecruiterRoute = pathname.startsWith('/recruiter')
    const isAuthRoute = pathname.startsWith('/auth')
    const isResetPasswordPage = pathname === '/auth/reset-password'
    const isChangePasswordPage = pathname === '/auth/change-password'

    // 1) Get user
    const {
        data: { user },
    } = await supabase.auth.getUser()

    // 2) Get role/status (edge-safe, same client)
    let userRole: UserRole | null = null
    let userStatus: UserStatus | null = null
    if (user) {
        const { data: info } = await supabase
            .from('users')
            .select('role,status')
            .eq('id', user.id)
            .maybeSingle()
        userRole = (info?.role as UserRole) ?? null
        userStatus = (info?.status as UserStatus) ?? null
    }

    // 3) RESET MODE: lock user to public + reset page only
    const isReset = user?.user_metadata?.reset_password === true

    if (user && isReset) {
        // Allow only: reset page
        if (isResetPasswordPage) {
            return supabaseResponse
        }
        // Everything else -> bounce to reset page
        return redirectToCanonicalSite('/auth/reset-password')
    }

    if (user && isChangePasswordPage) {
        // Allow only: change password page
        return supabaseResponse
    }

    // 4) Pending users go to onboarding (unless on onboarding/verification)
    const onboardingPath = '/auth/onboarding'
    if (user && userStatus === 'pending') {
        const alreadyOnOnboarding = pathname === onboardingPath
        const isVerificationFlow = pathname.startsWith('/auth/verify')
        if (!alreadyOnOnboarding && !isVerificationFlow) {
            return redirectToCanonicalSite(onboardingPath)
        }
        return supabaseResponse
    }

    // 5) Auth area: if fully active + has role, send to dashboard (but only if not reset mode; handled above)
    const dashboardPath =
        userRole === 'recruiter' ? '/recruiter/dashboard' : '/jobseeker/dashboard'

    if (isAuthRoute) {
        if (user && userStatus === 'active' && userRole) {
            return redirectToCanonicalSite(dashboardPath)
        }
        return supabaseResponse
    }

    // 6) Protected areas: require auth and correct role
    if (isJobSeekerRoute || isRecruiterRoute) {
        if (!user) {
            return redirectToCanonicalSite('/auth/login')
        }
        if (isJobSeekerRoute && userRole !== 'jobseeker') {
            return redirectToCanonicalSite('/auth/login')
        }
        if (isRecruiterRoute && userRole !== 'recruiter') {
            return redirectToCanonicalSite('/auth/login')
        }
        return supabaseResponse
    }

    // 7) Homepage: redirect authenticated active users to their dashboard
    if (pathname === '/' && user && userStatus === 'active' && userRole) {
        return redirectToCanonicalSite(dashboardPath)
    }

    // 8) Public routes pass through
    return supabaseResponse
}
