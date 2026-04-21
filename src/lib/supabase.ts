import { createClient } from "@supabase/supabase-js";
import { getRequiredEnv } from "./env";

const SUPABASE_URL = getRequiredEnv("VITE_SUPABASE_URL");
const SUPABASE_ANON_KEY = getRequiredEnv("VITE_SUPABASE_ANON_KEY");

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
