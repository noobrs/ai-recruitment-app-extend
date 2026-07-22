import 'server-only';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { publicConfig } from '@/config/public';
import { serverConfig } from '@/config/server';

let cachedAdminClient: SupabaseClient<Database> | null = null;

/**
 * Create (or reuse) a Supabase client authenticated with the service role key.
 * This should only be used in trusted server contexts.
 */
export function createAdminClient() {
    if (cachedAdminClient) {
        return cachedAdminClient;
    }

    cachedAdminClient = createClient<Database>(
        publicConfig.supabaseUrl,
        serverConfig.supabaseServiceRoleKey,
        {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
                detectSessionInUrl: false,
            },
        },
    );

    return cachedAdminClient;
}
