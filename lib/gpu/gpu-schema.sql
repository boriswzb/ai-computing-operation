
-- GPU资源管理系统 Schema
-- 独立于量化交易系统，使用独立数据库文件 data/gpu.db

-- GPU设备表
CREATE TABLE IF NOT EXISTS gpu_devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                    -- 设备名称，如 "NVIDIA H100 80GB"
  model TEXT NOT NULL,                   -- 型号：H100/A100/A800/RTX4090/MI300X
  manufacturer TEXT NOT NULL,            -- 厂商：NVIDIA/AMD/Intel/Huawei
  memory_gb INTEGER NOT NULL,            -- 显存容量(GB)
  compute_capability REAL,               -- 计算能力版本
  power_watt INTEGER,                    -- 功耗(W)
  nvlink_bandwidth REAL,                 -- NVLink带宽(GB/s)
  node_id TEXT NOT NULL,                 -- 所属节点
  status TEXT NOT NULL DEFAULT 'online' 
    CHECK(status IN ('online','offline','maintenance','fault','reserved')),
  rack_location TEXT,                    -- 机架位置
  purchase_date TEXT,                    -- 购买日期
  warranty_expire TEXT,                  -- 保修到期
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_gpu_node ON gpu_devices(node_id);
CREATE INDEX IF NOT EXISTS idx_gpu_status ON gpu_devices(status);
CREATE INDEX IF NOT EXISTS idx_gpu_model ON gpu_devices(model);

-- 节点/服务器表
CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                    -- 节点名称
  cpu_model TEXT,                        -- CPU型号
  cpu_count INTEGER,                     -- CPU核数
  ram_gb INTEGER,                        -- 内存(GB)
  ib_ip TEXT,                            -- InfiniBand IP
  management_ip TEXT,                    -- 管理IP (IPMI)
  rack_location TEXT,    -- 机架位置
  status TEXT NOT NULL DEFAULT 'online'
    CHECK(status IN ('online','offline','maintenance','fault')),
  gpu_count INTEGER NOT NULL DEFAULT 0,  -- GPU数量
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 资源池表
CREATE TABLE IF NOT EXISTS resource_pools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                    -- 池名称
  description TEXT,
  gpu_ids TEXT NOT NULL DEFAULT '[]',    -- GPU ID列表(JSON)
  network_type TEXT CHECK(network_type IN ('IB','RoCE','Ethernet','HCCS','None')), 
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','maintenance')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 用户/团队表
CREATE TABLE IF NOT EXISTS gpu_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('admin','user','viewer')),
  team TEXT,                             -- 所属团队/部门
  email TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 配额表
CREATE TABLE IF NOT EXISTS quotas (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES gpu_users(id),
  max_gpus INTEGER NOT NULL DEFAULT 0,           -- 最大GPU数
  max_concurrent_jobs INTEGER NOT NULL DEFAULT 0, -- 最大并发任务
  max_gpu_hours_per_day REAL NOT NULL DEFAULT 0,  -- 每日GPU小时配额
  priority INTEGER NOT NULL DEFAULT 0,            -- 优先级(越高越优先)
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_quotas_user ON quotas(user_id);

-- 作业/任务表
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES gpu_users(id),
  name TEXT NOT NULL,                    -- 作业名称
  type TEXT NOT NULL CHECK(type IN ('training','inference','data_processing','development','benchmark')),
  status TEXT NOT NULL DEFAULT 'queued' 
    CHECK(status IN ('queued','running','paused','completed','failed','cancelled')),
  priority INTEGER NOT NULL DEFAULT 0,   -- 优先级
  gpu_count INTEGER NOT NULL DEFAULT 1,  -- 请求GPU数
  gpu_ids TEXT DEFAULT '[]',             -- 分配的GPU ID列表(JSON)
  node_ids TEXT DEFAULT '[]',            -- 分配的节点ID列表(JSON)
  container_image TEXT,                  -- 容器镜像
  command TEXT,                          -- 启动命令
  working_dir TEXT,                      -- 工作目录
  env_vars TEXT DEFAULT '{}',            -- 环境变量(JSON)
  requested_memory_gb REAL,              -- 请求显存(GB)
  requested_cpu_count INTEGER,           -- 请求CPU核数
  requested_duration_hours REAL,         -- 请求时长(小时)
  started_at INTEGER,                    -- 开始时间
  finished_at INTEGER,                   -- 结束时间
  progress REAL DEFAULT 0,               -- 进度(0-100)
  checkpoint_path TEXT,                  -- Checkpoint路径
  exit_code INTEGER,                     -- 退出码
  error_message TEXT,                    -- 错误信息
  cost REAL DEFAULT 0,                   -- 费用
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_created ON jobs(created_at DESC);

-- 计量记录表
CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  job_id TEXT REFERENCES jobs(id),
  user_id TEXT NOT NULL REFERENCES gpu_users(id),
  gpu_id TEXT NOT NULL REFERENCES gpu_devices(id),
  start_time INTEGER NOT NULL,
  end_time INTEGER,
  gpu_type TEXT NOT NULL,                -- GPU型号(快照)
  rate_per_hour REAL NOT NULL,           -- 单价(元/小时)
  total_cost REAL DEFAULT 0,             -- 总费用
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_usage_job ON usage_records(job_id);
CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_records(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_time ON usage_records(start_time);

-- 监控指标表（时序数据）
CREATE TABLE IF NOT EXISTS metrics (
  id TEXT PRIMARY KEY,
  gpu_id TEXT NOT NULL REFERENCES gpu_devices(id),
  timestamp INTEGER NOT NULL,
  utilization REAL,                      -- GPU利用率(%)
  memory_used_gb REAL,                   -- 显存使用(GB)
  memory_total_gb REAL,                  -- 显存总量(GB)
  temperature REAL,                      -- 温度(°C)
  power_watt REAL,                       -- 功耗(W)
  fan_speed INTEGER,                     -- 风扇转速(%)
  pcie_throughput REAL,                  -- PCIe带宽
  nvlink_bandwidth REAL,                 -- NVLink带宽
  ecc_errors INTEGER,                    -- ECC错误计数
  xid_errors INTEGER                     -- XID错误计数
);
CREATE INDEX IF NOT EXISTS idx_metrics_gpu_time ON metrics(gpu_id, timestamp DESC);

-- 告警记录表
CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  gpu_id TEXT REFERENCES gpu_devices(id),
  node_id TEXT REFERENCES nodes(id),
  type TEXT NOT NULL CHECK(type IN ('temperature','power','memory','ecc_error','xid_error','utilization_low','utilization_high','offline','fault')),
  severity TEXT NOT NULL CHECK(severity IN ('info','warning','critical')),
  message TEXT NOT NULL,
  value REAL,                            -- 触发值
  threshold REAL,                        -- 阈值
  acknowledged INTEGER NOT NULL DEFAULT 0, -- 是否确认
  resolved INTEGER NOT NULL DEFAULT 0,   -- 是否已解决
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_alerts_gpu ON alerts(gpu_id);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_unresolved ON alerts(resolved) WHERE resolved = 0;

-- 计费规则表
CREATE TABLE IF NOT EXISTS billing_rates (
  id TEXT PRIMARY KEY,
  gpu_model TEXT NOT NULL UNIQUE,        -- GPU型号
  rate_per_hour REAL NOT NULL,           -- 单价(元/小时)
  effective_from INTEGER NOT NULL,       -- 生效时间
  effective_to INTEGER,                  -- 失效时间(NULL=当前有效)
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 账单表
CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES gpu_users(id),
  period_start INTEGER NOT NULL,
  period_end INTEGER NOT NULL,
  total_gpu_hours REAL NOT NULL DEFAULT 0,
  total_cost REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','overdue')),
  details TEXT DEFAULT '{}',             -- 明细(JSON)
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  paid_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bills_user ON bills(user_id);
CREATE INDEX IF NOT EXISTS idx_bills_period ON bills(period_start, period_end);

-- ========== Token Usage (Token级精确计量) ==========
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

-- ========== Model Providers (模型供应商) ==========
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

-- ========== Batch Jobs (批处理任务) ==========
CREATE TABLE IF NOT EXISTS batch_jobs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  model_id TEXT,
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

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
