// Konfigurasi Supabase.
// Publishable key AMAN untuk frontend: aksesnya dibatasi oleh Row Level Security di database.
// JANGAN PERNAH menaruh secret key / service_role key di file ini.
export const SUPABASE_URL = 'https://xtjjlmkhbpsxdzjjcjte.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_Q55hMyJx6cMGvUWD3BpUkQ_YwV1cGwm';

export const BUCKET = 'scan-surat';
export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB, sama dengan batas bucket
export const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
