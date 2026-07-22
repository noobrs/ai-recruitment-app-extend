import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database.types";
import { publicConfig } from "@/config/public";

export function createClient() {
    // Create a supabase client on the browser with project's credentials
    return createBrowserClient<Database>(
        publicConfig.supabaseUrl,
        publicConfig.supabaseAnonKey
    );
}
