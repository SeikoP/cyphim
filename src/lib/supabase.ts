import { createClient } from "@supabase/supabase-js";
import { getOptionalEnv } from "./env";

const SUPABASE_URL = getOptionalEnv("VITE_SUPABASE_URL") || "https://cyphim.invalid";
const SUPABASE_ANON_KEY = getOptionalEnv("VITE_SUPABASE_ANON_KEY") || "cyphim-missing-supabase-anon-key";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
