import { z } from 'zod';

const Profile = z.enum(['demo', 'lan', 'cell', 'test']);

const EnvSchema = z
  .object({
    PC_PROFILE: Profile.default('demo'),
    PC_DB_URL_APP: z.string().url(),
    PC_DB_URL_AUTH: z.string().url(),
    PC_AUTH_SECRET: z.string().min(32),
    PC_PUBLIC_URL: z.string().url(),
    PC_DATA_DIR: z.string().min(1),
    PC_LAN_TENANT_ID: z.uuid().optional(),
    PC_WEB_DIST: z.string().optional(),
    PC_MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
    PC_TLS_CERT_FILE: z.string().optional(),
    PC_TLS_KEY_FILE: z.string().optional(),
    PC_VERSION: z.string().default('0.0.0-dev'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().default(3000),
  })
  .refine((e) => e.PC_PROFILE !== 'lan' || !!e.PC_LAN_TENANT_ID, { message: 'PC_LAN_TENANT_ID is required in the lan profile' });

export type ApiProfile = z.infer<typeof Profile>;

export interface ApiConfig {
  readonly profile: ApiProfile;
  readonly appDbUrl: string;
  readonly authDbUrl: string;
  readonly authSecret: string;
  readonly publicUrl: string;
  readonly dataDir: string;
  /** In `lan` the device serves exactly one tenant; elsewhere the tenant comes from the routed request. */
  readonly lanTenantId?: string;
  readonly webDist?: string;
  readonly maxUploadBytes: number;
  readonly tls?: { readonly certFile: string; readonly keyFile: string };
  readonly version: string;
  readonly host: string;
  readonly port: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const e = EnvSchema.parse(env);
  return {
    profile: e.PC_PROFILE,
    appDbUrl: e.PC_DB_URL_APP,
    authDbUrl: e.PC_DB_URL_AUTH,
    authSecret: e.PC_AUTH_SECRET,
    publicUrl: e.PC_PUBLIC_URL,
    dataDir: e.PC_DATA_DIR,
    ...(e.PC_LAN_TENANT_ID ? { lanTenantId: e.PC_LAN_TENANT_ID } : {}),
    ...(e.PC_WEB_DIST ? { webDist: e.PC_WEB_DIST } : {}),
    maxUploadBytes: e.PC_MAX_UPLOAD_BYTES,
    ...(e.PC_TLS_CERT_FILE && e.PC_TLS_KEY_FILE ? { tls: { certFile: e.PC_TLS_CERT_FILE, keyFile: e.PC_TLS_KEY_FILE } } : {}),
    version: e.PC_VERSION,
    host: e.HOST,
    port: e.PORT,
  };
}
