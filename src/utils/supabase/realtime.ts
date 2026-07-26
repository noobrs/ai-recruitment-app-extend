import { createClient } from '@/utils/supabase/client'

export function createRealtimeClient() {
    // The browser client restores the caller's Auth session from cookies.
    // A bare supabase-js client would subscribe as anon and has no RLS identity.
    return createClient()
}
