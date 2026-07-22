import { createClient } from '@supabase/supabase-js'
import { publicConfig } from '@/config/public'

export function createRealtimeClient() {
    return createClient(
        publicConfig.supabaseUrl,
        publicConfig.supabaseAnonKey
    )
}
