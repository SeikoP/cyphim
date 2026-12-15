import { createClient } from "@supabase/supabase-js";
import { CONFIGURED_SUPABASE_ANON_KEY, CONFIGURED_SUPABASE_URL } from "./supabase-config";

const SUPABASE_URL = CONFIGURED_SUPABASE_URL || "https://cyphim.invalid";
const SUPABASE_ANON_KEY = CONFIGURED_SUPABASE_ANON_KEY || "cyphim-missing-supabase-anon-key";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
