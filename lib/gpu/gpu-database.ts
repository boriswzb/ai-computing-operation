/**
 * GPU算力运营系统 — 服务端 SQLite 数据库
 * 独立数据库文件 data/gpu.db
 */

import { promises as fs } from 'fs';
import { existsSync, mkdirSync } from 'fs';
import path from 'path';
import initSqlJs from 'sql.js';

const DB_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'gpu.db');

let SQL: any = null;
let _db: any = null;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS gpu_devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  model TEXT NOT NULL,
  manufacturer TEXT NOT NULL,
  memory_gb INTEGER NOT NULL,
  compute_capability REAL,
  power_watt INTEGER,
  nvlink_bandwidth REAL,
  node_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'online',
  rack_location TEXT,
  purchase_date TEXT,
  warranty_expire TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gpu_node ON gpu_devices(node_id);
CREATE INDEX IF NOT EXISTS idx_gpu_status ON gpu_devices(status);
CREATE INDEX IF NOT EXISTS idx_gpu_model ON gpu_devices(model);

CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cpu_model TEXT,
  cpu_count INTEGER,
  ram_gb INTEGER,
  ib_ip TEXT,
  management_ip TEXT,
  rack_location TEXT,
  status TEXT NOT NULL DEFAULT 'online',
  gpu_count INTEGER NOT NULL DEFAULT 0,
  region_id TEXT,
  az TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS resource_pools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  gpu_ids TEXT NOT NULL DEFAULT '[]',
  network_type TEXT CHECK(network_type IN ('IB','RoCE','Ethernet','HCCS','None')),
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  contact_email TEXT,
  billing_address TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  org_id TEXT,
  team TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_org ON users(org_id);

CREATE TABLE IF NOT EXISTS quotas (
  id TEXT PRIMARY KEY,
  org_id TEXT,
  user_id TEXT,
  max_gpus INTEGER NOT NULL DEFAULT 0,
  max_concurrent_jobs INTEGER NOT NULL DEFAULT 0,
  max_gpu_hours_per_day REAL NOT NULL DEFAULT 0,
  max_token_quota INTEGER NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quotas_org ON quotas(org_id);
CREATE INDEX IF NOT EXISTS idx_quotas_user ON quotas(user_id);

CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'v1',
  provider TEXT NOT NULL,
  model_type TEXT NOT NULL,
  parameter_count TEXT,
  context_length INTEGER,
  quantization TEXT,
  memory_requirement_gb REAL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  tags TEXT DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_models_type ON models(model_type);
CREATE INDEX IF NOT EXISTS idx_models_status ON models(status);

CREATE TABLE IF NOT EXISTS inference_endpoints (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  model_id TEXT NOT NULL,
  gpu_id TEXT,
  endpoint_url TEXT,
  status TEXT NOT NULL DEFAULT 'inactive',
  replicas INTEGER NOT NULL DEFAULT 1,
  max_concurrent_requests INTEGER,
  avg_latency_ms REAL,
  tokens_per_second REAL,
  auto_scaling INTEGER NOT NULL DEFAULT 0,
  min_replicas INTEGER NOT NULL DEFAULT 1,
  max_replicas INTEGER NOT NULL DEFAULT 4,
  region_id TEXT,
  availability_zone TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_endpoints_model ON inference_endpoints(model_id);
CREATE INDEX IF NOT EXISTS idx_endpoints_status ON inference_endpoints(status);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  org_id TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  priority INTEGER NOT NULL DEFAULT 0,
  gpu_count INTEGER NOT NULL DEFAULT 1,
  gpu_ids TEXT DEFAULT '[]',
  node_ids TEXT DEFAULT '[]',
  model_id TEXT,
  container_image TEXT,
  command TEXT,
  working_dir TEXT,
  env_vars TEXT DEFAULT '{}',
  requested_memory_gb REAL,
  requested_cpu_count INTEGER,
  requested_duration_hours REAL,
  region_id TEXT,
  preferred_region TEXT,
  cross_region_enabled INTEGER DEFAULT 0,
  started_at INTEGER,
  finished_at INTEGER,
  progress REAL DEFAULT 0,
  checkpoint_path TEXT,
  exit_code INTEGER,
  error_message TEXT,
  cost REAL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_jobs_org ON jobs(org_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_created ON jobs(created_at DESC);

CREATE TABLE IF NOT EXISTS metrics (
  id TEXT PRIMARY KEY,
  gpu_id TEXT NOT NULL,
  timestamp INTEGER NOT NULL,
  utilization REAL,
  memory_used_gb REAL,
  memory_total_gb REAL,
  temperature REAL,
  power_watt REAL,
  fan_speed INTEGER,
  pcie_throughput REAL,
  nvlink_bandwidth REAL,
  ecc_errors INTEGER,
  xid_errors INTEGER
);
CREATE INDEX IF NOT EXISTS idx_metrics_gpu_time ON metrics(gpu_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS token_usage (
  id TEXT PRIMARY KEY,
  endpoint_id TEXT,
  user_id TEXT,
  org_id TEXT,
  model_id TEXT,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  queue_time_ms REAL,
  prefill_time_ms REAL,
  decode_time_ms REAL,
  latency_ms REAL,
  cost REAL DEFAULT 0,
  provider_id TEXT,
  request_id TEXT,
  timestamp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_token_user ON token_usage(user_id);
CREATE INDEX IF NOT EXISTS idx_token_org ON token_usage(org_id);
CREATE INDEX IF NOT EXISTS idx_token_endpoint ON token_usage(endpoint_id);
CREATE INDEX IF NOT EXISTS idx_token_time ON token_usage(timestamp);
CREATE INDEX IF NOT EXISTS idx_token_provider ON token_usage(provider_id);
CREATE INDEX IF NOT EXISTS idx_token_cache ON token_usage(cache_read_tokens);

CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  job_id TEXT,
  user_id TEXT NOT NULL,
  org_id TEXT,
  gpu_id TEXT NOT NULL,
  start_time INTEGER NOT NULL,
  end_time INTEGER,
  gpu_type TEXT NOT NULL,
  rate_per_hour REAL NOT NULL,
  total_cost REAL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_job ON usage_records(job_id);
CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_records(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_org ON usage_records(org_id);
CREATE INDEX IF NOT EXISTS idx_usage_time ON usage_records(start_time);

CREATE TABLE IF NOT EXISTS billing_rates (
  id TEXT PRIMARY KEY,
  gpu_model TEXT NOT NULL,
  rate_per_hour REAL NOT NULL,
  rate_per_1k_tokens REAL,
  billing_unit TEXT NOT NULL DEFAULT 'gpu_hour',
  effective_from INTEGER NOT NULL,
  effective_to INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  period_start INTEGER NOT NULL,
  period_end INTEGER NOT NULL,
  total_gpu_hours REAL NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  total_requests INTEGER NOT NULL DEFAULT 0,
  subtotal REAL NOT NULL DEFAULT 0,
  discount REAL NOT NULL DEFAULT 0,
  tax REAL NOT NULL DEFAULT 0,
  total_cost REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  details TEXT DEFAULT '{}',
  created_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bills_org ON bills(org_id);
CREATE INDEX IF NOT EXISTS idx_bills_period ON bills(period_start, period_end);

CREATE TABLE IF NOT EXISTS sla_policies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  org_id TEXT,
  metric_name TEXT NOT NULL,
  threshold REAL NOT NULL,
  unit TEXT NOT NULL,
  evaluation_window TEXT NOT NULL,
  penalty_description TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sla_violations (
  id TEXT PRIMARY KEY,
  sla_policy_id TEXT NOT NULL,
  org_id TEXT,
  violation_time INTEGER NOT NULL,
  actual_value REAL NOT NULL,
  threshold_value REAL NOT NULL,
  duration_seconds INTEGER,
  resolved INTEGER NOT NULL DEFAULT 0,
  resolved_at INTEGER,
  penalty_applied REAL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sla_violations_org ON sla_violations(org_id);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  gpu_id TEXT,
  node_id TEXT,
  type TEXT NOT NULL,
  severity TEXT NOT NULL,
  message TEXT NOT NULL,
  value REAL,
  threshold REAL,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_alerts_gpu ON alerts(gpu_id);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts(created_at DESC);

CREATE TABLE IF NOT EXISTS service_catalog (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  service_type TEXT NOT NULL,
  gpu_model TEXT,
  unit_price REAL NOT NULL,
  unit TEXT NOT NULL,
  billing_cycle TEXT NOT NULL DEFAULT 'hourly',
  status TEXT NOT NULL DEFAULT 'active',
  features TEXT DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit_price REAL NOT NULL,
  total_price REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  start_date INTEGER,
  end_date INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_org ON orders(org_id);

-- VDC管理
CREATE TABLE IF NOT EXISTS vdcs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  region TEXT NOT NULL,
  az TEXT NOT NULL,
  org_id TEXT REFERENCES organizations(id),
  parent_vdc_id TEXT REFERENCES vdcs(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','maintenance')),
  gpu_quota INTEGER NOT NULL DEFAULT 0,
  gpu_allocated INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- VDC配额
CREATE TABLE IF NOT EXISTS vdc_quotas (
  id TEXT PRIMARY KEY,
  vdc_id TEXT NOT NULL REFERENCES vdcs(id),
  parent_quota_id TEXT REFERENCES vdc_quotas(id),
  quota_type TEXT NOT NULL DEFAULT 'dedicated' CHECK(quota_type IN ('dedicated','shared','burst')),
  max_gpus INTEGER NOT NULL DEFAULT 0,
  max_concurrent_jobs INTEGER NOT NULL DEFAULT 0,
  max_gpu_hours_per_day REAL NOT NULL DEFAULT 0,
  max_token_quota INTEGER NOT NULL DEFAULT 0,
  max_storage_gb INTEGER NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 0,
  burst_percent INTEGER NOT NULL DEFAULT 0,
  effective_from INTEGER NOT NULL DEFAULT (unixepoch()),
  effective_to INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- VDC使用记录
CREATE TABLE IF NOT EXISTS vdc_usage (
  id TEXT PRIMARY KEY,
  vdc_id TEXT NOT NULL REFERENCES vdcs(id),
  date TEXT NOT NULL,
  gpu_hours REAL NOT NULL DEFAULT 0,
  jobs_count INTEGER NOT NULL DEFAULT 0,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  storage_used_gb REAL NOT NULL DEFAULT 0,
  peak_gpus INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 角色表
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  role_type TEXT NOT NULL DEFAULT 'custom' CHECK(role_type IN ('system','tenant_admin','custom')),
  permissions TEXT NOT NULL DEFAULT '[]',
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 用户角色分配
CREATE TABLE IF NOT EXISTS user_role_assignments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  role_id TEXT NOT NULL REFERENCES roles(id),
  vdc_id TEXT REFERENCES vdcs(id),
  org_id TEXT REFERENCES organizations(id),
  granted_by TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 节点表添加vdc_id
-- ALTER TABLE nodes ADD COLUMN vdc_id TEXT REFERENCES vdcs(id);
-- ALTER TABLE nodes ADD COLUMN region TEXT;
-- ALTER TABLE nodes ADD COLUMN az TEXT;
-- (已通过外部ALTER添加)

-- ========== API Keys for Token Gateway ==========
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  key_value TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT 'default',
  permissions TEXT NOT NULL DEFAULT '["chat","models"]',
  rate_limit_rpm INTEGER DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_api_keys_org ON api_keys(org_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_value ON api_keys(key_value);

-- ========== Phase 1: Bare Metal GPU Rental ==========
CREATE TABLE IF NOT EXISTS gpu_reservations (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  gpu_model TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  type TEXT NOT NULL DEFAULT 'on_demand' CHECK(type IN ('reserved','on_demand','spot')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','active','expired','revoked','rejected')),
  purpose TEXT,
  duration_hours INTEGER NOT NULL DEFAULT 24,
  started_at INTEGER,
  expires_at INTEGER,
  hourly_rate REAL NOT NULL DEFAULT 0,
  auto_approve INTEGER NOT NULL DEFAULT 0,
  approved_by TEXT,
  approved_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_reservations_org ON gpu_reservations(org_id);
CREATE INDEX IF NOT EXISTS idx_reservations_user ON gpu_reservations(user_id);
CREATE INDEX IF NOT EXISTS idx_reservations_status ON gpu_reservations(status);

CREATE TABLE IF NOT EXISTS gpu_allocations (
  id TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL REFERENCES gpu_reservations(id),
  device_id TEXT NOT NULL REFERENCES gpu_devices(id),
  node_id TEXT NOT NULL REFERENCES nodes(id),
  allocated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  released_at INTEGER,
  cost REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_allocations_reservation ON gpu_allocations(reservation_id);
CREATE INDEX IF NOT EXISTS idx_allocations_device ON gpu_allocations(device_id);

-- ========== Phase 2: Tokens Service Provider ==========
CREATE TABLE IF NOT EXISTS model_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  api_key_encrypted TEXT NOT NULL,
  models_json TEXT NOT NULL DEFAULT '[]',
  cost_input_per_1k REAL NOT NULL DEFAULT 0,
  cost_output_per_1k REAL NOT NULL DEFAULT 0,
  markup_percent REAL NOT NULL DEFAULT 30,
  rate_limit_rpm INTEGER DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','error')),
  priority INTEGER NOT NULL DEFAULT 0,
  avg_latency_ms REAL DEFAULT 0,
  success_rate REAL DEFAULT 100,
  last_health_check INTEGER,
  total_requests INTEGER DEFAULT 0,
  failed_requests INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS api_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  model_requested TEXT NOT NULL,
  model_used TEXT,
  provider_id TEXT REFERENCES model_providers(id),
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  input_cost REAL NOT NULL DEFAULT 0,
  output_cost REAL NOT NULL DEFAULT 0,
  total_cost REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER,
  status_code INTEGER NOT NULL DEFAULT 200,
  error_message TEXT,
  is_structured INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_requests_tenant ON api_requests(tenant_id);
CREATE INDEX IF NOT EXISTS idx_requests_user ON api_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_requests_time ON api_requests(created_at DESC);

-- ========== Batch Jobs ==========
CREATE TABLE IF NOT EXISTS batch_jobs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  model_id TEXT REFERENCES models(id),
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','completed','failed','cancelled')),
  input_file_url TEXT,
  output_file_url TEXT,
  total_requests INTEGER NOT NULL DEFAULT 0,
  completed_requests INTEGER NOT NULL DEFAULT 0,
  failed_requests INTEGER NOT NULL DEFAULT 0,
  discount_percent INTEGER NOT NULL DEFAULT 50,
  cost REAL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  completed_at INTEGER,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_batch_status ON batch_jobs(status);
CREATE INDEX IF NOT EXISTS idx_batch_org ON batch_jobs(org_id);

CREATE TABLE IF NOT EXISTS batch_job_requests (
  id TEXT PRIMARY KEY,
  batch_job_id TEXT NOT NULL REFERENCES batch_jobs(id),
  custom_id TEXT,
  input_json TEXT,
  output_json TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','completed','failed','cancelled')),
  tokens_used INTEGER DEFAULT 0,
  cost REAL DEFAULT 0,
  error_message TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bjr_batch ON batch_job_requests(batch_job_id);
CREATE INDEX IF NOT EXISTS idx_bjr_status ON batch_job_requests(status);
CREATE INDEX IF NOT EXISTS idx_bjr_custom ON batch_job_requests(custom_id);

-- ========== Phase 3: Agent Orchestration ==========
CREATE TABLE IF NOT EXISTS agent_skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'general',
  icon TEXT DEFAULT '🤖',
  workflow_config TEXT NOT NULL DEFAULT '{}',
  tools_json TEXT NOT NULL DEFAULT '[]',
  required_models TEXT NOT NULL DEFAULT '[]',
  gpu_required INTEGER NOT NULL DEFAULT 0,
  pricing_type TEXT NOT NULL DEFAULT 'free' CHECK(pricing_type IN ('free','per_call','subscription')),
  price_per_call REAL NOT NULL DEFAULT 0,
  author TEXT NOT NULL DEFAULT 'platform',
  version TEXT NOT NULL DEFAULT '1.0.0',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','beta','deprecated')),
  call_count INTEGER NOT NULL DEFAULT 0,
  rating REAL DEFAULT 5.0,
  tags_json TEXT DEFAULT '[]',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_skills_category ON agent_skills(category);
CREATE INDEX IF NOT EXISTS idx_skills_status ON agent_skills(status);

CREATE TABLE IF NOT EXISTS agent_subscriptions (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  skill_id TEXT NOT NULL REFERENCES agent_skills(id),
  status TEXT NOT NULL DEFAULT 'active',
  calls_used INTEGER NOT NULL DEFAULT 0,
  calls_limit INTEGER NOT NULL DEFAULT 1000,
  started_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_subs_org ON agent_subscriptions(org_id);

CREATE TABLE IF NOT EXISTS agent_executions (
  id TEXT PRIMARY KEY,
  skill_id TEXT NOT NULL REFERENCES agent_skills(id),
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  input_text TEXT,
  output_text TEXT,
  tokens_used INTEGER DEFAULT 0,
  cost REAL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','completed','failed','timeout')),
  duration_ms INTEGER,
  error_message TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_exec_org ON agent_executions(org_id);
CREATE INDEX IF NOT EXISTS idx_exec_skill ON agent_executions(skill_id);
CREATE INDEX IF NOT EXISTS idx_exec_time ON agent_executions(created_at DESC);

-- ========== Phase 4: User Registration & Wallet ==========
CREATE TABLE IF NOT EXISTS user_wallets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  balance REAL NOT NULL DEFAULT 0,
  frozen_amount REAL NOT NULL DEFAULT 0,
  total_recharged REAL NOT NULL DEFAULT 0,
  total_consumed REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_wallets_user ON user_wallets(user_id);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  wallet_id TEXT NOT NULL REFERENCES user_wallets(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK(type IN ('recharge', 'consume', 'refund', 'bonus', 'withdrawal')),
  amount REAL NOT NULL,
  balance_after REAL NOT NULL,
  description TEXT,
  related_order_id TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('pending', 'completed', 'failed', 'cancelled')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_transactions_wallet ON wallet_transactions(wallet_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON wallet_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_time ON wallet_transactions(created_at DESC);

-- ========== Phase 5: Packages & Subscriptions ==========
CREATE TABLE IF NOT EXISTS packages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  package_type TEXT NOT NULL CHECK(package_type IN ('free', 'developer', 'professional', 'enterprise', 'custom')),
  price_monthly REAL NOT NULL DEFAULT 0,
  price_yearly REAL NOT NULL DEFAULT 0,
  token_quota INTEGER NOT NULL DEFAULT 0,
  gpu_hours_quota INTEGER NOT NULL DEFAULT 0,
  api_key_limit INTEGER NOT NULL DEFAULT 1,
  concurrent_jobs INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 0,
  features TEXT DEFAULT '[]',
  is_public INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive', 'deprecated')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS user_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  package_id TEXT NOT NULL REFERENCES packages(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'expired', 'cancelled', 'suspended')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly', 'yearly')),
  price_paid REAL NOT NULL DEFAULT 0,
  token_used INTEGER NOT NULL DEFAULT 0,
  gpu_hours_used REAL NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_sub_user ON user_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_sub_package ON user_subscriptions(package_id);
CREATE INDEX IF NOT EXISTS idx_sub_status ON user_subscriptions(status);

-- ========== Phase 6: Spot Instances ==========
CREATE TABLE IF NOT EXISTS spot_instances (
  id TEXT PRIMARY KEY,
  gpu_model TEXT NOT NULL,
  node_id TEXT REFERENCES nodes(id),
  gpu_id TEXT REFERENCES gpu_devices(id),
  spot_price REAL NOT NULL,
  on_demand_price REAL NOT NULL,
  discount_percent REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available', 'claimed', 'terminated', 'expired')),
  max_duration_hours INTEGER NOT NULL DEFAULT 1,
  checkpoint_required INTEGER NOT NULL DEFAULT 1,
  claimed_by TEXT REFERENCES users(id),
  claimed_at INTEGER,
  expires_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_spot_status ON spot_instances(status);
CREATE INDEX IF NOT EXISTS idx_spot_gpu ON spot_instances(gpu_model);

CREATE TABLE IF NOT EXISTS spot_bids (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  gpu_model TEXT NOT NULL,
  max_price REAL NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'fulfilled', 'cancelled', 'expired')),
  fulfilled_instance_id TEXT REFERENCES spot_instances(id),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bids_user ON spot_bids(user_id);
CREATE INDEX IF NOT EXISTS idx_bids_status ON spot_bids(status);

-- ========== Phase 7: Storage & Volumes ==========
CREATE TABLE IF NOT EXISTS storage_volumes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  org_id TEXT REFERENCES organizations(id),
  size_gb INTEGER NOT NULL,
  used_gb REAL NOT NULL DEFAULT 0,
  volume_type TEXT NOT NULL DEFAULT 'ssd' CHECK(volume_type IN ('ssd', 'hdd', 'nvme')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'attached', 'detached', 'deleted')),
  attached_to TEXT,
  region TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_volumes_user ON storage_volumes(user_id);
CREATE INDEX IF NOT EXISTS idx_volumes_status ON storage_volumes(status);

CREATE TABLE IF NOT EXISTS volume_snapshots (
  id TEXT PRIMARY KEY,
  volume_id TEXT NOT NULL REFERENCES storage_volumes(id),
  name TEXT NOT NULL,
  size_gb INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('creating', 'completed', 'deleted')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_snapshots_volume ON volume_snapshots(volume_id);

-- ========== Phase 8: Scheduled Jobs ==========
CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  org_id TEXT REFERENCES organizations(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('training', 'inference', 'data_processing', 'backup', 'custom')),
  cron_expression TEXT NOT NULL,
  command TEXT,
  gpu_count INTEGER NOT NULL DEFAULT 1,
  gpu_model TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'completed', 'failed')),
  last_run_at INTEGER,
  next_run_at INTEGER,
  run_count INTEGER NOT NULL DEFAULT 0,
  success_count INTEGER NOT NULL DEFAULT 0,
  timeout_hours REAL NOT NULL DEFAULT 24,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_scheduled_user ON scheduled_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_status ON scheduled_jobs(status);
CREATE INDEX IF NOT EXISTS idx_scheduled_next ON scheduled_jobs(next_run_at);

-- ========== Phase 9: Cost Allocation & Budgets ==========
CREATE TABLE IF NOT EXISTS cost_centers (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  description TEXT,
  parent_id TEXT REFERENCES cost_centers(id),
  budget_monthly REAL NOT NULL DEFAULT 0,
  budget_alert_threshold REAL NOT NULL DEFAULT 80,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_cost_center_org ON cost_centers(org_id);

CREATE TABLE IF NOT EXISTS budget_alerts (
  id TEXT PRIMARY KEY,
  cost_center_id TEXT REFERENCES cost_centers(id),
  org_id TEXT NOT NULL REFERENCES organizations(id),
  alert_type TEXT NOT NULL CHECK(alert_type IN ('threshold_exceeded', 'anomaly_detected', 'forecast_overspend')),
  severity TEXT NOT NULL DEFAULT 'warning' CHECK(severity IN ('info', 'warning', 'critical')),
  message TEXT NOT NULL,
  value REAL,
  threshold REAL,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_budget_alerts_org ON budget_alerts(org_id);

-- ========== Phase 10: Model Marketplace ==========
CREATE TABLE IF NOT EXISTS marketplace_models (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  description TEXT,
  model_type TEXT NOT NULL,
  base_model_id TEXT REFERENCES models(id),
  price_per_call REAL NOT NULL DEFAULT 0,
  price_per_token REAL NOT NULL DEFAULT 0,
  price_fixed REAL NOT NULL DEFAULT 0,
  pricing_type TEXT NOT NULL CHECK(pricing_type IN ('free', 'per_call', 'per_token', 'fixed', 'subscription')),
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review', 'approved', 'rejected', 'delisted')),
  downloads INTEGER NOT NULL DEFAULT 0,
  rating REAL DEFAULT 5.0,
  review_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_marketplace_status ON marketplace_models(status);
CREATE INDEX IF NOT EXISTS idx_marketplace_type ON marketplace_models(model_type);

CREATE TABLE IF NOT EXISTS marketplace_purchases (
  id TEXT PRIMARY KEY,
  buyer_id TEXT NOT NULL REFERENCES users(id),
  model_id TEXT NOT NULL REFERENCES marketplace_models(id),
  pricing_type TEXT NOT NULL,
  amount_paid REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_purchases_buyer ON marketplace_purchases(buyer_id);

-- ========== Phase 11: Auto-scaling Policies ==========
CREATE TABLE IF NOT EXISTS autoscaling_policies (
  id TEXT PRIMARY KEY,
  endpoint_id TEXT NOT NULL REFERENCES inference_endpoints(id),
  name TEXT NOT NULL,
  min_replicas INTEGER NOT NULL DEFAULT 0,
  max_replicas INTEGER NOT NULL DEFAULT 10,
  metric TEXT NOT NULL DEFAULT 'requests_per_second' CHECK(metric IN ('requests_per_second', 'gpu_utilization', 'queue_depth', 'latency_p99')),
  target_value REAL NOT NULL DEFAULT 100,
  scale_up_cooldown_seconds INTEGER NOT NULL DEFAULT 60,
  scale_down_cooldown_seconds NOT NULL DEFAULT 300,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_autoscaling_endpoint ON autoscaling_policies(endpoint_id);

-- ========== Observability: Request Traces ==========
CREATE TABLE IF NOT EXISTS request_traces (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES api_requests(id),
  trace_id TEXT NOT NULL,
  span_name TEXT NOT NULL,
  span_type TEXT NOT NULL CHECK(span_type IN ('gateway','router','provider','model','prefill','decode')),
  start_time_ms INTEGER NOT NULL,
  end_time_ms INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  parent_span_id TEXT,
  attributes TEXT DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'ok' CHECK(status IN ('ok','error','timeout')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_trace_req ON request_traces(request_id);
CREATE INDEX IF NOT EXISTS idx_trace_trace ON request_traces(trace_id);
CREATE INDEX IF NOT EXISTS idx_trace_time ON request_traces(start_time_ms);

-- ========== Observability: Latency Buckets ==========
CREATE TABLE IF NOT EXISTS latency_buckets (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES api_requests(id),
  trace_id TEXT NOT NULL,
  ttft_ms REAL,
  tpot_ms REAL,
  total_latency_ms REAL,
  queue_time_ms REAL,
  prefill_time_ms REAL,
  decode_time_ms REAL,
  network_time_ms REAL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_lb_trace ON latency_buckets(trace_id);

-- ========== Benchmark & Model Evaluation ==========
CREATE TABLE IF NOT EXISTS benchmark_tasks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  model_ids TEXT NOT NULL DEFAULT '[]',
  dataset_name TEXT,
  dataset_size INTEGER DEFAULT 0,
  metrics TEXT NOT NULL DEFAULT '["accuracy","latency","cost","throughput"]',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','completed','failed')),
  created_by TEXT,
  org_id TEXT,
  total_tests INTEGER NOT NULL DEFAULT 0,
  completed_tests INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER,
  completed_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_bt_status ON benchmark_tasks(status);
CREATE INDEX IF NOT EXISTS idx_bt_org ON benchmark_tasks(org_id);

CREATE TABLE IF NOT EXISTS benchmark_results (
  id TEXT PRIMARY KEY,
  benchmark_id TEXT NOT NULL REFERENCES benchmark_tasks(id),
  model_id TEXT NOT NULL,
  model_name TEXT NOT NULL,
  metric_name TEXT NOT NULL,
  metric_value REAL NOT NULL DEFAULT 0,
  raw_data TEXT DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_br_benchmark ON benchmark_results(benchmark_id);
CREATE INDEX IF NOT EXISTS idx_br_model ON benchmark_results(model_id);

CREATE TABLE IF NOT EXISTS model_scores (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL UNIQUE,
  model_name TEXT NOT NULL,
  overall_score REAL NOT NULL DEFAULT 0,
  latency_score REAL NOT NULL DEFAULT 0,
  cost_score REAL NOT NULL DEFAULT 0,
  quality_score REAL NOT NULL DEFAULT 0,
  throughput_score REAL NOT NULL DEFAULT 0,
  rankings TEXT DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_ms_model ON model_scores(model_id);
CREATE INDEX IF NOT EXISTS idx_ms_score ON model_scores(overall_score DESC);

-- ========== Fine-tuning Service (对标 Together AI) ==========
CREATE TABLE IF NOT EXISTS finetune_tasks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  base_model_id TEXT REFERENCES models(id),
  base_model_name TEXT,
  task_type TEXT NOT NULL DEFAULT 'sft' CHECK(task_type IN ('sft','instruction','dpo')),
  dataset_name TEXT,
  dataset_size INTEGER DEFAULT 0,
  dataset_url TEXT,
  hyperparameters TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','queued','running','paused','completed','failed','cancelled')),
  progress REAL DEFAULT 0,
  org_id TEXT REFERENCES organizations(id),
  user_id TEXT REFERENCES users(id),
  gpu_count INTEGER NOT NULL DEFAULT 1,
  gpu_model TEXT,
  estimated_cost REAL DEFAULT 0,
  actual_cost REAL DEFAULT 0,
  estimated_duration_minutes INTEGER DEFAULT 0,
  actual_duration_minutes INTEGER DEFAULT 0,
  output_model_id TEXT,
  output_model_name TEXT,
  metrics TEXT DEFAULT '{}',
  error_message TEXT,
  started_at INTEGER,
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ft_status ON finetune_tasks(status);
CREATE INDEX IF NOT EXISTS idx_ft_org ON finetune_tasks(org_id);
CREATE INDEX IF NOT EXISTS idx_ft_user ON finetune_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_ft_model ON finetune_tasks(base_model_id);

CREATE TABLE IF NOT EXISTS finetune_checkpoints (
  id TEXT PRIMARY KEY,
  finetune_task_id TEXT NOT NULL REFERENCES finetune_tasks(id),
  checkpoint_name TEXT NOT NULL,
  step INTEGER NOT NULL DEFAULT 0,
  loss REAL,
  metrics TEXT DEFAULT '{}',
  file_path TEXT,
  size_mb REAL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fc_task ON finetune_checkpoints(finetune_task_id);

-- ========== Multi-Region Scheduling System (对标 Lambda Labs, CoreWeave, Nebius) ==========
CREATE TABLE IF NOT EXISTS regions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  country TEXT NOT NULL,
  city TEXT NOT NULL,
  lat REAL,
  lng REAL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','maintenance','inactive')),
  gpu_capacity INTEGER NOT NULL DEFAULT 0,
  gpu_available INTEGER NOT NULL DEFAULT 0,
  network_latency_ms REAL DEFAULT 0,
  electricity_cost_factor REAL DEFAULT 1.0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_regions_status ON regions(status);

CREATE TABLE IF NOT EXISTS region_quotas (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  region_id TEXT NOT NULL REFERENCES regions(id),
  max_gpus INTEGER NOT NULL DEFAULT 0,
  max_concurrent_jobs INTEGER NOT NULL DEFAULT 0,
  max_gpu_hours_per_day REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_rq_org ON region_quotas(org_id);
CREATE INDEX IF NOT EXISTS idx_rq_region ON region_quotas(region_id);

CREATE TABLE IF NOT EXISTS region_scheduling_policies (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  policy_name TEXT NOT NULL,
  priority_regions TEXT NOT NULL DEFAULT '[]',
  failover_regions TEXT NOT NULL DEFAULT '[]',
  load_balance_strategy TEXT NOT NULL DEFAULT 'least_loaded' CHECK(load_balance_strategy IN ('round_robin','least_loaded','latency_based','cost_based')),
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_rsp_org ON region_scheduling_policies(org_id);

-- ========== KV Cache 前缀缓存系统 (对标 Fireworks AI, SGLang RadixAttention) ==========
CREATE TABLE IF NOT EXISTS kv_cache_entries (
  id TEXT PRIMARY KEY,
  endpoint_id TEXT NOT NULL REFERENCES inference_endpoints(id),
  prefix_hash TEXT NOT NULL,
  prefix_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  hit_count INTEGER NOT NULL DEFAULT 0,
  last_hit_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER,
  size_mb REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_kvc_endpoint ON kv_cache_entries(endpoint_id);
CREATE INDEX IF NOT EXISTS idx_kvc_hash ON kv_cache_entries(prefix_hash);
CREATE INDEX IF NOT EXISTS idx_kvc_expires ON kv_cache_entries(expires_at);

CREATE TABLE IF NOT EXISTS kv_cache_stats (
  id TEXT PRIMARY KEY,
  endpoint_id TEXT NOT NULL REFERENCES inference_endpoints(id),
  period TEXT NOT NULL CHECK(period IN ('hour','day')),
  total_requests INTEGER NOT NULL DEFAULT 0,
  cache_hits INTEGER NOT NULL DEFAULT 0,
  cache_misses INTEGER NOT NULL DEFAULT 0,
  hit_rate REAL NOT NULL DEFAULT 0,
  saved_compute_ms REAL NOT NULL DEFAULT 0,
  saved_cost REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_kvs_endpoint ON kv_cache_stats(endpoint_id);
CREATE INDEX IF NOT EXISTS idx_kvs_period ON kv_cache_stats(period);

-- ========== KV Cache 配置表 ==========
CREATE TABLE IF NOT EXISTS kv_cache_config (
  id TEXT PRIMARY KEY,
  endpoint_id TEXT NOT NULL UNIQUE REFERENCES inference_endpoints(id),
  enabled INTEGER NOT NULL DEFAULT 1,
  ttl_seconds INTEGER NOT NULL DEFAULT 3600,
  max_entries INTEGER NOT NULL DEFAULT 1000,
  min_prefix_length INTEGER NOT NULL DEFAULT 64,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- ========== Structured Output / JSON Mode (对标 Fireworks AI, OpenAI, Baseten) ==========
CREATE TABLE IF NOT EXISTS output_schemas (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  schema_definition TEXT NOT NULL DEFAULT '{}',
  org_id TEXT REFERENCES organizations(id),
  user_id TEXT REFERENCES users(id),
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_os_org ON output_schemas(org_id);

CREATE TABLE IF NOT EXISTS schema_validations (
  id TEXT PRIMARY KEY,
  request_id TEXT REFERENCES api_requests(id),
  schema_id TEXT REFERENCES output_schemas(id),
  is_valid INTEGER NOT NULL DEFAULT 0,
  validation_errors TEXT,
  model_output TEXT,
  corrected_output TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_sv_request ON schema_validations(request_id);
CREATE INDEX IF NOT EXISTS idx_sv_schema ON schema_validations(schema_id);

-- ========== Model Marketplace Enhancement (Round 5) ==========
-- Model Versions (对标 HuggingFace model cards, Replicate versions)
CREATE TABLE IF NOT EXISTS model_versions (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES models(id),
  version TEXT NOT NULL,
  base_model TEXT,
  architecture TEXT,
  license TEXT,
  file_size_gb REAL,
  download_count INTEGER DEFAULT 0,
  tags TEXT DEFAULT '[]',
  changelog TEXT,
  weights_url TEXT,
  is_default INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_mv_model ON model_versions(model_id);
CREATE INDEX IF NOT EXISTS idx_mv_default ON model_versions(is_default);

-- Model Reviews (对标 HuggingFace discussions, community ratings)
CREATE TABLE IF NOT EXISTS model_reviews (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES models(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
  title TEXT,
  content TEXT,
  helpful_count INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_mr_model ON model_reviews(model_id);
CREATE INDEX IF NOT EXISTS idx_mr_user ON model_reviews(user_id);

-- Model Categories (对标 HuggingFace task categories)
CREATE TABLE IF NOT EXISTS model_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  icon TEXT,
  parent_id TEXT REFERENCES model_categories(id),
  sort_order INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_mc_slug ON model_categories(slug);

-- Model-Category Mappings (many-to-many)
CREATE TABLE IF NOT EXISTS model_category_mappings (
  model_id TEXT NOT NULL REFERENCES models(id),
  category_id TEXT NOT NULL REFERENCES model_categories(id),
  PRIMARY KEY (model_id, category_id)
);
CREATE INDEX IF NOT EXISTS idx_mcm_model ON model_category_mappings(model_id);
CREATE INDEX IF NOT EXISTS idx_mcm_cat ON model_category_mappings(category_id);

-- Model Downloads tracking (对标 HuggingFace download counts)
CREATE TABLE IF NOT EXISTS model_downloads (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES models(id),
  version_id TEXT REFERENCES model_versions(id),
  user_id TEXT REFERENCES users(id),
  download_type TEXT NOT NULL CHECK(download_type IN ('api', 'weights', 'container')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_md_model ON model_downloads(model_id);
CREATE INDEX IF NOT EXISTS idx_md_time ON model_downloads(created_at);

-- ========== Model Deployments (对标 Replicate Deployments, Baseten, Seldon) ==========
CREATE TABLE IF NOT EXISTS model_deployments (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES models(id),
  version_id TEXT REFERENCES model_versions(id),
  endpoint_id TEXT REFERENCES inference_endpoints(id),
  deployment_type TEXT NOT NULL DEFAULT 'production' CHECK(deployment_type IN ('production','staging','canary')),
  traffic_percent INTEGER NOT NULL DEFAULT 100 CHECK(traffic_percent >= 0 AND traffic_percent <= 100),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','rollback')),
  deployed_by TEXT,
  deployed_at INTEGER,
  rollback_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_md_model ON model_deployments(model_id);
CREATE INDEX IF NOT EXISTS idx_md_endpoint ON model_deployments(endpoint_id);
CREATE INDEX IF NOT EXISTS idx_md_status ON model_deployments(status);

-- ========== A/B Tests (对标 Baseten A/B Testing, Seldon Multi-Model Routing) ==========
CREATE TABLE IF NOT EXISTS ab_tests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  model_a_id TEXT NOT NULL REFERENCES models(id),
  model_b_id TEXT NOT NULL REFERENCES models(id),
  endpoint_id TEXT REFERENCES inference_endpoints(id),
  traffic_split_a INTEGER NOT NULL DEFAULT 50 CHECK(traffic_split_a >= 0 AND traffic_split_a <= 100),
  traffic_split_b INTEGER NOT NULL DEFAULT 50 CHECK(traffic_split_b >= 0 AND traffic_split_b <= 100),
  status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','paused','completed')),
  metric TEXT NOT NULL DEFAULT 'latency' CHECK(metric IN ('latency','cost','quality')),
  winner TEXT CHECK(winner IN ('A','B','tie')),
  confidence REAL DEFAULT 0,
  started_at INTEGER,
  ended_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_ab_status ON ab_tests(status);
CREATE INDEX IF NOT EXISTS idx_ab_endpoint ON ab_tests(endpoint_id);

-- ========== A/B Test Results ==========
CREATE TABLE IF NOT EXISTS ab_test_results (
  id TEXT PRIMARY KEY,
  ab_test_id TEXT NOT NULL REFERENCES ab_tests(id),
  model_version TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  avg_latency REAL DEFAULT 0,
  avg_cost REAL DEFAULT 0,
  error_rate REAL DEFAULT 0,
  quality_score REAL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_abr_test ON ab_test_results(ab_test_id);

-- ========== Deployment History (Audit Trail) ==========
CREATE TABLE IF NOT EXISTS deployment_history (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES models(id),
  version_id TEXT REFERENCES model_versions(id),
  action TEXT NOT NULL CHECK(action IN ('deploy','rollback','scale','update')),
  previous_state TEXT DEFAULT '{}',
  new_state TEXT DEFAULT '{}',
  performed_by TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_dh_model ON deployment_history(model_id);
CREATE INDEX IF NOT EXISTS idx_dh_time ON deployment_history(created_at DESC);

-- ========== SLA 量化指标 ==========
CREATE TABLE IF NOT EXISTS sla_metrics (
  id TEXT PRIMARY KEY,
  metric_name TEXT NOT NULL,
  metric_type TEXT NOT NULL CHECK(metric_type IN ('availability','latency','throughput','error_rate')),
  target_value REAL NOT NULL,
  actual_value REAL NOT NULL,
  unit TEXT NOT NULL,
  evaluation_period TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'compliant' CHECK(status IN ('compliant','violation','warning')),
  measured_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_sm_name ON sla_metrics(metric_name);
CREATE INDEX IF NOT EXISTS idx_sm_time ON sla_metrics(measured_at);

-- ========== 安全审计日志 ==========
CREATE TABLE IF NOT EXISTS security_audit_log (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK(event_type IN ('auth','api_access','config_change','data_access','deployment')),
  severity TEXT NOT NULL CHECK(severity IN ('info','warning','critical')),
  user_id TEXT,
  ip_address TEXT,
  resource_type TEXT,
  resource_id TEXT,
  action TEXT NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('success','failure')),
  details TEXT DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_sal_time ON security_audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_sal_user ON security_audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_sal_event ON security_audit_log(event_type);

-- ========== 速率限制追踪 ==========
CREATE TABLE IF NOT EXISTS rate_limit_tracking (
  id TEXT PRIMARY KEY,
  api_key_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  requests_count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  window_duration_seconds INTEGER NOT NULL DEFAULT 60,
  is_limited INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
`;

export async function getGpuDb(): Promise<any> {
  if (_db) return _db;

  if (!SQL) {
    SQL = await initSqlJs({
      locateFile: (file: string) => path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', file),
    });
  }

  if (!existsSync(DB_DIR)) {
    mkdirSync(DB_DIR, { recursive: true });
  }

  if (existsSync(DB_PATH)) {
    const buffer = await fs.readFile(DB_PATH);
    _db = new SQL.Database(buffer);
  } else {
    _db = new SQL.Database();
  }

  _db.run(SCHEMA_SQL);

  if (!existsSync(DB_PATH)) {
    await saveDb();
  }

  return _db;
}

export async function saveDb(): Promise<void> {
  if (!_db) return;
  const data = _db.export();
  await fs.writeFile(DB_PATH, Buffer.from(data));
}

export async function closeDb(): Promise<void> {
  if (_db) {
    _db.close();
    _db = null;
  }
}
