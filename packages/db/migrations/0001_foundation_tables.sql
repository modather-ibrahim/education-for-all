CREATE SCHEMA "core_tenancy";
--> statement-breakpoint
CREATE SCHEMA "core_config";
--> statement-breakpoint
CREATE SCHEMA "core_audit";
--> statement-breakpoint
CREATE SCHEMA "platform_events";
--> statement-breakpoint
CREATE TABLE "core_tenancy"."document_counters" (
	"tenant_id" uuid NOT NULL,
	"origin_node" text NOT NULL,
	"doc_type" text NOT NULL,
	"fiscal_year" smallint NOT NULL,
	"last_value" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_counters_tenant_id_origin_node_doc_type_fiscal_year_pk" PRIMARY KEY("tenant_id","origin_node","doc_type","fiscal_year")
);
--> statement-breakpoint
CREATE TABLE "core_tenancy"."memberships" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"school_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "memberships_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "memberships_user_role_uq" UNIQUE("tenant_id","user_id","role")
);
--> statement-breakpoint
CREATE TABLE "core_tenancy"."operations" (
	"tenant_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"payload_hash" text NOT NULL,
	"kind" text NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "operations_tenant_id_operation_id_pk" PRIMARY KEY("tenant_id","operation_id")
);
--> statement-breakpoint
CREATE TABLE "core_tenancy"."schools" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"name_norm" text GENERATED ALWAYS AS (app.ar_normalize(name_ar || ' ' || name_en)) STORED,
	"curriculum_profile" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "schools_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "core_tenancy"."tenants" (
	"tenant_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"country_profile" text NOT NULL,
	"region" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "tenants_tenant_id_pk" PRIMARY KEY("tenant_id"),
	CONSTRAINT "tenants_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "core_config"."settings" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"layer" text NOT NULL,
	"school_id" uuid,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "settings_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "settings_scope_key_uq" UNIQUE NULLS NOT DISTINCT("tenant_id","layer","school_id","key")
);
--> statement-breakpoint
CREATE TABLE "core_audit"."audit_log" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"subject" text NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "audit_log_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "platform_events"."outbox" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"topic" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"operation_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbox_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "outbox_tenant_seq_uq" UNIQUE("tenant_id","seq")
);
--> statement-breakpoint
CREATE TABLE "platform_events"."outbox_deliveries" (
	"tenant_id" uuid NOT NULL,
	"outbox_id" uuid NOT NULL,
	"queue" text NOT NULL,
	"job_id" text NOT NULL,
	"relayed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbox_deliveries_tenant_id_outbox_id_pk" PRIMARY KEY("tenant_id","outbox_id")
);
--> statement-breakpoint
CREATE TABLE "platform_events"."outbox_sequences" (
	"tenant_id" uuid NOT NULL,
	"last_seq" bigint NOT NULL,
	CONSTRAINT "outbox_sequences_tenant_id_pk" PRIMARY KEY("tenant_id")
);
--> statement-breakpoint
ALTER TABLE "core_tenancy"."memberships" ADD CONSTRAINT "memberships_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "core_tenancy"."tenants"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_tenancy"."schools" ADD CONSTRAINT "schools_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "core_tenancy"."tenants"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memberships_user_idx" ON "core_tenancy"."memberships" USING btree ("tenant_id","user_id");