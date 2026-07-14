import { type EmailOtpType } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { publicConfig } from '@/config/public'

function getSafeRedirectUrl(next: string | null): URL {
    const fallback = new URL('/', publicConfig.siteOrigin)
    if (!next) return fallback

    try {
        const url = new URL(next, `${publicConfig.siteOrigin}/`)
        return url.origin === publicConfig.siteOrigin ? url : fallback
    } catch {
        return fallback
    }
}

/*
 * Confirm Email Verification Link Route
 */
export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url)
    const token_hash = searchParams.get('token_hash')
    const type = searchParams.get('type') as EmailOtpType | null
    const redirectTo = getSafeRedirectUrl(searchParams.get('next'))

    if (token_hash && type) {
        const supabase = await createClient()

        const { error } = await supabase.auth.verifyOtp({
            type,
            token_hash,
        })

        if (type === 'recovery') {
            const { error } = await supabase.auth.updateUser({
                data: {
                    reset_password: true,
                },
            });
            if (error) {
                return NextResponse.redirect(
                    new URL('/auth/verify/error', publicConfig.siteOrigin),
                )
            }
        }

        if (!error) {
            return NextResponse.redirect(redirectTo)
        }
    }

    // return the user to an error page with some instructions
    return NextResponse.redirect(
        new URL('/auth/verify/error', publicConfig.siteOrigin),
    )
}
