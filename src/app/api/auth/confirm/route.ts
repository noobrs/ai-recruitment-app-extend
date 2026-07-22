import { type EmailOtpType } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { publicConfig } from '@/config/public'

type SupportedEmailOtpType = Extract<EmailOtpType, 'email' | 'recovery'>

function getSupportedEmailOtpType(type: string | null): SupportedEmailOtpType | null {
    return type === 'email' || type === 'recovery' ? type : null
}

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
    const type = getSupportedEmailOtpType(searchParams.get('type'))
    const redirectTo = getSafeRedirectUrl(searchParams.get('next'))

    if (token_hash && type) {
        try {
            const supabase = await createClient()

            const { error: verificationError } = await supabase.auth.verifyOtp({
                type,
                token_hash,
            })

            if (verificationError) {
                return NextResponse.redirect(
                    new URL('/auth/verify/error', publicConfig.siteOrigin),
                )
            }

            if (type === 'recovery') {
                const { error: updateError } = await supabase.auth.updateUser({
                    data: {
                        reset_password: true,
                    },
                });
                if (updateError) {
                    return NextResponse.redirect(
                        new URL('/auth/verify/error', publicConfig.siteOrigin),
                    )
                }
            }

            return NextResponse.redirect(redirectTo)
        } catch {
            return NextResponse.redirect(
                new URL('/auth/verify/error', publicConfig.siteOrigin),
            )
        }
    }

    // return the user to an error page with some instructions
    return NextResponse.redirect(
        new URL('/auth/verify/error', publicConfig.siteOrigin),
    )
}
