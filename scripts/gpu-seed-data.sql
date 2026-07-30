-- GPU运营系统种子数据
-- 清空现有数据（按外键依赖顺序）
DELETE FROM alerts;
DELETE FROM sla_violations;
DELETE FROM sla_policies;
DELETE FROM bills;
DELETE FROM orders;
DELETE FROM usage_records;
DELETE FROM token_usage;
DELETE FROM metrics;
DELETE FROM jobs;
DELETE FROM inference_endpoints;
DELETE FROM quotas;
DELETE FROM models;
DELETE FROM gpu_devices;
DELETE FROM nodes;
DELETE FROM resource_pools;
DELETE FROM users;
DELETE FROM organizations;
DELETE FROM billing_rates;
DELETE FROM service_catalog;

-- =============================================
-- 1. 组织 (organizations)
-- =============================================
INSERT INTO organizations (id, name, description, contact_email, billing_address, status) VALUES
('org_nvidia_pilot', 'NVIDIA Pilot Team', '英伟达内部试点团队', 'pilot@nvidia.com', '2788 San Tomas Expy, Santa Clara, CA', 'active'),
('org_deepmind_lab', 'DeepMind Lab', '前沿大模型研究实验室', 'admin@deepmind-lab.io', '6 Pancras Square, London, UK', 'active'),
('org_startup_ai', 'StartupAI Inc.', 'AI创业公司，专注代码生成模型', 'ops@startupai.dev', '100 Main St, San Francisco, CA', 'active'),
('org_edu_university', '国立大学AI中心', '高校科研算力平台', 'hpc@university.edu', '1 University Ave, Beijing', 'active');

-- =============================================
-- 2. 用户 (users)
-- =============================================
INSERT INTO users (id, username, email, role, org_id, team, status) VALUES
('usr_admin', 'platform_admin', 'admin@platform.io', 'platform_admin', NULL, 'Platform', 'active'),
('usr_nv_zhang', 'zhang_wei', 'zhang@nvidia.com', 'org_admin', 'org_nvidia_pilot', 'Infra', 'active'),
('usr_nv_li', 'li_ming', 'li.ming@nvidia.com', 'user', 'org_nvidia_pilot', 'DL Training', 'active'),
('usr_dm_sarah', 'sarah_j', 'sarah@deepmind-lab.io', 'org_admin', 'org_deepmind_lab', 'Research', 'active'),
('usr_dm_alex', 'alex_k', 'alex@deepmind-lab.io', 'user', 'org_deepmind_lab', 'LLM Team', 'active'),
('usr_sa_emma', 'emma_w', 'emma@startupai.dev', 'org_admin', 'org_startup_ai', 'Engineering', 'active'),
('usr_sa_chen', 'chen_dev', 'chen@startupai.dev', 'user', 'org_startup_ai', 'Backend', 'active'),
('usr_edu_prof', 'prof_wang', 'wang@university.edu', 'org_admin', 'org_edu_university', 'CS Dept', 'active'),
('usr_edu_phd', 'phd_liu', 'liu@university.edu', 'user', 'org_edu_university', 'AI Lab', 'active'),
('usr_viewer_guest', 'guest_viewer', 'guest@temp.io', 'viewer', 'org_startup_ai', 'External', 'active');

-- =============================================
-- 3. 节点 (nodes)
-- =============================================
INSERT INTO nodes (id, name, cpu_model, cpu_count, ram_gb, ib_ip, management_ip, rack_location, status, gpu_count) VALUES
('node_a01', 'DGX-A100-01', 'AMD EPYC 7742', 128, 1024, '10.0.1.101', '192.168.1.101', 'Rack-A01-U10', 'online', 8),
('node_a02', 'DGX-A100-02', 'AMD EPYC 7742', 128, 1024, '10.0.1.102', '192.168.1.102', 'Rack-A01-U12', 'online', 8),
('node_a03', 'DGX-A100-03', 'AMD EPYC 7742', 128, 1024, '10.0.1.103', '192.168.1.103', 'Rack-A01-U14', 'maintenance', 8),
('node_b01', 'HGX-H100-01', 'Intel Xeon Platinum 8490H', 128, 2048, '10.0.2.101', '192.168.2.101', 'Rack-B02-U05', 'online', 8),
('node_b02', 'HGX-H100-02', 'Intel Xeon Platinum 8490H', 128, 2048, '10.0.2.102', '192.168.2.102', 'Rack-B02-U07', 'online', 8),
('node_b03', 'HGX-H100-03', 'Intel Xeon Platinum 8490H', 128, 2048, '10.0.2.103', '192.168.2.103', 'Rack-B02-U09', 'online', 8),
('node_b04', 'HGX-H100-04', 'Intel Xeon Platinum 8490H', 128, 2048, '10.0.2.104', '192.168.2.104', 'Rack-B02-U11', 'fault', 8),
('node_c01', 'GPU-Cloud-C01', 'AMD EPYC 7642', 64, 512, '10.0.3.101', '192.168.3.101', 'Rack-C03-U20', 'online', 4),
('node_c02', 'GPU-Cloud-C02', 'AMD EPYC 7642', 64, 512, '10.0.3.102', '192.168.3.102', 'Rack-C03-U22', 'online', 4);

-- =============================================
-- 4. GPU设备 (gpu_devices)
-- =============================================
INSERT INTO gpu_devices (id, name, model, manufacturer, memory_gb, compute_capability, power_watt, nvlink_bandwidth, node_id, status, rack_location, purchase_date, warranty_expire) VALUES
('gpu_a01_01', 'A100-SXM4-80GB-01', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a01', 'online', 'A01-U10-SLOT0', '2023-03-15', '2026-03-15'),
('gpu_a01_02', 'A100-SXM4-80GB-02', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a01', 'online', 'A01-U10-SLOT1', '2023-03-15', '2026-03-15'),
('gpu_a01_03', 'A100-SXM4-80GB-03', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a01', 'online', 'A01-U10-SLOT2', '2023-03-15', '2026-03-15'),
('gpu_a01_04', 'A100-SXM4-80GB-04', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a01', 'online', 'A01-U10-SLOT3', '2023-03-15', '2026-03-15'),
('gpu_a01_05', 'A100-SXM4-80GB-05', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a01', 'online', 'A01-U10-SLOT4', '2023-03-15', '2026-03-15'),
('gpu_a01_06', 'A100-SXM4-80GB-06', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a01', 'online', 'A01-U10-SLOT5', '2023-03-15', '2026-03-15'),
('gpu_a01_07', 'A100-SXM4-80GB-07', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a01', 'online', 'A01-U10-SLOT6', '2023-03-15', '2026-03-15'),
('gpu_a01_08', 'A100-SXM4-80GB-08', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a01', 'online', 'A01-U10-SLOT7', '2023-03-15', '2026-03-15'),
('gpu_a02_01', 'A100-SXM4-80GB-09', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a02', 'online', 'A01-U12-SLOT0', '2023-03-15', '2026-03-15'),
('gpu_a02_02', 'A100-SXM4-80GB-10', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a02', 'online', 'A01-U12-SLOT1', '2023-03-15', '2026-03-15'),
('gpu_a02_03', 'A100-SXM4-80GB-11', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a02', 'online', 'A01-U12-SLOT2', '2023-03-15', '2026-03-15'),
('gpu_a02_04', 'A100-SXM4-80GB-12', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a02', 'online', 'A01-U12-SLOT3', '2023-03-15', '2026-03-15'),
('gpu_a02_05', 'A100-SXM4-80GB-13', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a02', 'online', 'A01-U12-SLOT4', '2023-03-15', '2026-03-15'),
('gpu_a02_06', 'A100-SXM4-80GB-14', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a02', 'online', 'A01-U12-SLOT5', '2023-03-15', '2026-03-15'),
('gpu_a02_07', 'A100-SXM4-80GB-15', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a02', 'online', 'A01-U12-SLOT6', '2023-03-15', '2026-03-15'),
('gpu_a02_08', 'A100-SXM4-80GB-16', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a02', 'online', 'A01-U12-SLOT7', '2023-03-15', '2026-03-15'),
('gpu_a03_01', 'A100-SXM4-80GB-17', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a03', 'maintenance', 'A01-U14-SLOT0', '2023-04-20', '2026-04-20'),
('gpu_a03_02', 'A100-SXM4-80GB-18', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a03', 'maintenance', 'A01-U14-SLOT1', '2023-04-20', '2026-04-20'),
('gpu_a03_03', 'A100-SXM4-80GB-19', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a03', 'maintenance', 'A01-U14-SLOT2', '2023-04-20', '2026-04-20'),
('gpu_a03_04', 'A100-SXM4-80GB-20', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a03', 'maintenance', 'A01-U14-SLOT3', '2023-04-20', '2026-04-20'),
('gpu_a03_05', 'A100-SXM4-80GB-21', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a03', 'maintenance', 'A01-U14-SLOT4', '2023-04-20', '2026-04-20'),
('gpu_a03_06', 'A100-SXM4-80GB-22', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a03', 'maintenance', 'A01-U14-SLOT5', '2023-04-20', '2026-04-20'),
('gpu_a03_07', 'A100-SXM4-80GB-23', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a03', 'maintenance', 'A01-U14-SLOT6', '2023-04-20', '2026-04-20'),
('gpu_a03_08', 'A100-SXM4-80GB-24', 'A100-SXM4-80GB', 'NVIDIA', 80, 8.0, 400, 600, 'node_a03', 'maintenance', 'A01-U14-SLOT7', '2023-04-20', '2026-04-20'),
('gpu_b01_01', 'H100-SXM5-80GB-01', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b01', 'online', 'B02-U05-SLOT0', '2024-06-01', '2027-06-01'),
('gpu_b01_02', 'H100-SXM5-80GB-02', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b01', 'online', 'B02-U05-SLOT1', '2024-06-01', '2027-06-01'),
('gpu_b01_03', 'H100-SXM5-80GB-03', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b01', 'online', 'B02-U05-SLOT2', '2024-06-01', '2027-06-01'),
('gpu_b01_04', 'H100-SXM5-80GB-04', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b01', 'online', 'B02-U05-SLOT3', '2024-06-01', '2027-06-01'),
('gpu_b01_05', 'H100-SXM5-80GB-05', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b01', 'online', 'B02-U05-SLOT4', '2024-06-01', '2027-06-01'),
('gpu_b01_06', 'H100-SXM5-80GB-06', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b01', 'online', 'B02-U05-SLOT5', '2024-06-01', '2027-06-01'),
('gpu_b01_07', 'H100-SXM5-80GB-07', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b01', 'online', 'B02-U05-SLOT6', '2024-06-01', '2027-06-01'),
('gpu_b01_08', 'H100-SXM5-80GB-08', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b01', 'online', 'B02-U05-SLOT7', '2024-06-01', '2027-06-01'),
('gpu_b02_01', 'H100-SXM5-80GB-09', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b02', 'online', 'B02-U07-SLOT0', '2024-06-01', '2027-06-01'),
('gpu_b02_02', 'H100-SXM5-80GB-10', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b02', 'online', 'B02-U07-SLOT1', '2024-06-01', '2027-06-01'),
('gpu_b02_03', 'H100-SXM5-80GB-11', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b02', 'online', 'B02-U07-SLOT2', '2024-06-01', '2027-06-01'),
('gpu_b02_04', 'H100-SXM5-80GB-12', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b02', 'online', 'B02-U07-SLOT3', '2024-06-01', '2027-06-01'),
('gpu_b02_05', 'H100-SXM5-80GB-13', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b02', 'online', 'B02-U07-SLOT4', '2024-06-01', '2027-06-01'),
('gpu_b02_06', 'H100-SXM5-80GB-14', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b02', 'online', 'B02-U07-SLOT5', '2024-06-01', '2027-06-01'),
('gpu_b02_07', 'H100-SXM5-80GB-15', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b02', 'online', 'B02-U07-SLOT6', '2024-06-01', '2027-06-01'),
('gpu_b02_08', 'H100-SXM5-80GB-16', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b02', 'online', 'B02-U07-SLOT7', '2024-06-01', '2027-06-01'),
('gpu_b03_01', 'H100-SXM5-80GB-17', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b03', 'online', 'B02-U09-SLOT0', '2024-08-15', '2027-08-15'),
('gpu_b03_02', 'H100-SXM5-80GB-18', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b03', 'online', 'B02-U09-SLOT1', '2024-08-15', '2027-08-15'),
('gpu_b03_03', 'H100-SXM5-80GB-19', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b03', 'online', 'B02-U09-SLOT2', '2024-08-15', '2027-08-15'),
('gpu_b03_04', 'H100-SXM5-80GB-20', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b03', 'online', 'B02-U09-SLOT3', '2024-08-15', '2027-08-15'),
('gpu_b03_05', 'H100-SXM5-80GB-21', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b03', 'online', 'B02-U09-SLOT4', '2024-08-15', '2027-08-15'),
('gpu_b03_06', 'H100-SXM5-80GB-22', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b03', 'online', 'B02-U09-SLOT5', '2024-08-15', '2027-08-15'),
('gpu_b03_07', 'H100-SXM5-80GB-23', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b03', 'online', 'B02-U09-SLOT6', '2024-08-15', '2027-08-15'),
('gpu_b03_08', 'H100-SXM5-80GB-24', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b03', 'online', 'B02-U09-SLOT7', '2024-08-15', '2027-08-15'),
('gpu_b04_01', 'H100-SXM5-80GB-25', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b04', 'fault', 'B02-U11-SLOT0', '2024-08-15', '2027-08-15'),
('gpu_b04_02', 'H100-SXM5-80GB-26', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b04', 'fault', 'B02-U11-SLOT1', '2024-08-15', '2027-08-15'),
('gpu_b04_03', 'H100-SXM5-80GB-27', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b04', 'fault', 'B02-U11-SLOT2', '2024-08-15', '2027-08-15'),
('gpu_b04_04', 'H100-SXM5-80GB-28', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b04', 'fault', 'B02-U11-SLOT3', '2024-08-15', '2027-08-15'),
('gpu_b04_05', 'H100-SXM5-80GB-29', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b04', 'fault', 'B02-U11-SLOT4', '2024-08-15', '2027-08-15'),
('gpu_b04_06', 'H100-SXM5-80GB-30', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b04', 'fault', 'B02-U11-SLOT5', '2024-08-15', '2027-08-15'),
('gpu_b04_07', 'H100-SXM5-80GB-31', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b04', 'fault', 'B02-U11-SLOT6', '2024-08-15', '2027-08-15'),
('gpu_b04_08', 'H100-SXM5-80GB-32', 'H100-SXM5-80GB', 'NVIDIA', 80, 9.0, 700, 900, 'node_b04', 'fault', 'B02-U11-SLOT7', '2024-08-15', '2027-08-15'),
('gpu_c01_01', 'L40S-48GB-01', 'L40S', 'NVIDIA', 48, 8.9, 350, 0, 'node_c01', 'online', 'C03-U20-SLOT0', '2024-09-01', '2027-09-01'),
('gpu_c01_02', 'L40S-48GB-02', 'L40S', 'NVIDIA', 48, 8.9, 350, 0, 'node_c01', 'online', 'C03-U20-SLOT1', '2024-09-01', '2027-09-01'),
('gpu_c01_03', 'L40S-48GB-03', 'L40S', 'NVIDIA', 48, 8.9, 350, 0, 'node_c01', 'online', 'C03-U20-SLOT2', '2024-09-01', '2027-09-01'),
('gpu_c01_04', 'L40S-48GB-04', 'L40S', 'NVIDIA', 48, 8.9, 350, 0, 'node_c01', 'online', 'C03-U20-SLOT3', '2024-09-01', '2027-09-01'),
('gpu_c02_01', 'L40S-48GB-05', 'L40S', 'NVIDIA', 48, 8.9, 350, 0, 'node_c02', 'online', 'C03-U22-SLOT0', '2024-09-01', '2027-09-01'),
('gpu_c02_02', 'L40S-48GB-06', 'L40S', 'NVIDIA', 48, 8.9, 350, 0, 'node_c02', 'online', 'C03-U22-SLOT1', '2024-09-01', '2027-09-01'),
('gpu_c02_03', 'L40S-48GB-07', 'L40S', 'NVIDIA', 48, 8.9, 350, 0, 'node_c02', 'online', 'C03-U22-SLOT2', '2024-09-01', '2027-09-01'),
('gpu_c02_04', 'L40S-48GB-08', 'L40S', 'NVIDIA', 48, 8.9, 350, 0, 'node_c02', 'online', 'C03-U22-SLOT3', '2024-09-01', '2027-09-01');

-- =============================================
-- 5. 资源池 (resource_pools)
-- =============================================
INSERT INTO resource_pools (id, name, description, gpu_ids, network_type, status) VALUES
('pool_a100_dual', 'A100 Dual-Node Pool', '2台DGX A100，16卡80GB，NVLink+IB', '["gpu_a01_01","gpu_a01_02","gpu_a01_03","gpu_a01_04","gpu_a01_05","gpu_a01_06","gpu_a01_07","gpu_a01_08","gpu_a02_01","gpu_a02_02","gpu_a02_03","gpu_a02_04","gpu_a02_05","gpu_a02_06","gpu_a02_07","gpu_a02_08"]', 'IB', 'active'),
('pool_h100_3node', 'H100 3-Node Cluster', '3台HGX H100，24卡80GB，NVSwitch+IB', '["gpu_b01_01","gpu_b01_02","gpu_b01_03","gpu_b01_04","gpu_b01_05","gpu_b01_06","gpu_b01_07","gpu_b01_08","gpu_b02_01","gpu_b02_02","gpu_b02_03","gpu_b02_04","gpu_b02_05","gpu_b02_06","gpu_b02_07","gpu_b02_08","gpu_b03_01","gpu_b03_02","gpu_b03_03","gpu_b03_04","gpu_b03_05","gpu_b03_06","gpu_b03_07","gpu_b03_08"]', 'IB', 'active'),
('pool_l40s_inference', 'L40S Inference Pool', '2台L40S，8卡48GB，推理专用', '["gpu_c01_01","gpu_c01_02","gpu_c01_03","gpu_c01_04","gpu_c02_01","gpu_c02_02","gpu_c02_03","gpu_c02_04"]', 'RoCE', 'active'),
('pool_maintenance', 'Maintenance Pool', '维护中的GPU资源', '["gpu_a03_01","gpu_a03_02","gpu_a03_03","gpu_a03_04","gpu_a03_05","gpu_a03_06","gpu_a03_07","gpu_a03_08"]', 'IB', 'maintenance');

-- =============================================
-- 6. 配额 (quotas)
-- =============================================
INSERT INTO quotas (id, org_id, user_id, max_gpus, max_concurrent_jobs, max_gpu_hours_per_day, max_token_quota, priority) VALUES
('quota_nvidia', 'org_nvidia_pilot', NULL, 32, 10, 768, 10000000, 8),
('quota_nv_zhang', NULL, 'usr_nv_zhang', 16, 5, 384, 5000000, 9),
('quota_nv_li', NULL, 'usr_nv_li', 8, 3, 192, 2000000, 5),
('quota_deepmind', 'org_deepmind_lab', NULL, 24, 8, 576, 8000000, 7),
('quota_dm_sarah', NULL, 'usr_dm_sarah', 16, 4, 384, 4000000, 8),
('quota_dm_alex', NULL, 'usr_dm_alex', 8, 3, 192, 2000000, 5),
('quota_startup', 'org_startup_ai', NULL, 8, 4, 192, 3000000, 6),
('quota_sa_emma', NULL, 'usr_sa_emma', 4, 2, 96, 1500000, 7),
('quota_sa_chen', NULL, 'usr_sa_chen', 2, 2, 48, 500000, 4),
('quota_edu', 'org_edu_university', NULL, 12, 5, 288, 5000000, 5),
('quota_edu_prof', NULL, 'usr_edu_prof', 8, 3, 192, 3000000, 6),
('quota_edu_phd', NULL, 'usr_edu_phd', 4, 2, 96, 1000000, 4);

-- =============================================
-- 7. 模型 (models)
-- =============================================
INSERT INTO models (id, name, version, provider, model_type, parameter_count, context_length, quantization, memory_requirement_gb, description, status, tags) VALUES
('mod_llama3_405b', 'Llama 3.1 405B', 'v1', 'Meta', 'llm', '405B', 128000, 'FP8', 160, 'Meta最新开源旗舰大语言模型', 'active', '["llama","open-source","flagship"]'),
('mod_deepseek_v3', 'DeepSeek-V3', 'v1', 'DeepSeek', 'llm', '671B', 128000, 'FP8', 240, 'DeepSeek MoE旗舰模型，671B总参数量', 'active', '["deepseek","moe","chinese"]'),
('mod_qwen25_72b', 'Qwen2.5-72B-Instruct', 'v1', 'Alibaba', 'llm', '72B', 128000, 'FP16', 144, '阿里通义千问2.5-72B指令微调版', 'active', '["qwen","alibaba","chinese"]'),
('mod_gpt4o', 'GPT-4o', '2024-11', 'OpenAI', 'llm', '1.8T', 128000, NULL, 0, 'OpenAI多模态旗舰（API-only）', 'active', '["openai","multimodal","api"]'),
('mod_claude_4_opus', 'Claude 4 Opus', 'v1', 'Anthropic', 'llm', 'unknown', 200000, NULL, 0, 'Anthropic最强模型（API-only）', 'active', '["anthropic","api"]'),
('mod_starcoder2_15b', 'StarCoder2-15B', 'v1', 'BigCode', 'code', '15B', 16384, 'FP16', 30, '代码生成与补全专用模型', 'active', '["code","open-source"]'),
('mod_whisper_v3', 'Whisper-v3-large', 'v1', 'OpenAI', 'audio', '1.55B', NULL, 'FP16', 6, '语音识别与翻译模型', 'active', '["audio","speech","open-source"]'),
('mod_stable_diffusion_3', 'Stable Diffusion 3', 'medium', 'StabilityAI', 'image', '2.2B', NULL, 'FP16', 10, '文本到图像生成模型', 'active', '["image","diffusion","open-source"]'),
('mod_embed_e5', 'multilingual-e5-large', 'v1', 'Microsoft', 'embedding', '560M', 512, 'FP16', 2.2, '多语言文本嵌入模型', 'active', '["embedding","multilingual"]'),
('mod_vlm_llava', 'LLaVA-1.5-13B', 'v1', 'UNC', 'vlm', '13B', 4096, 'FP16', 26, '视觉语言多模态模型', 'beta', '["vlm","multimodal","open-source"]');

-- =============================================
-- 8. 推理端点 (inference_endpoints)
-- =============================================
INSERT INTO inference_endpoints (id, name, model_id, gpu_id, endpoint_url, status, replicas, max_concurrent_requests, avg_latency_ms, tokens_per_second, auto_scaling, min_replicas, max_replicas) VALUES
('ep_qwen_prod', 'Qwen2.5-72B Production', 'mod_qwen25_72b', 'gpu_c01_01', 'http://10.0.3.101:8080', 'active', 2, 100, 45, 180, 1, 1, 4),
('ep_qwen_backup', 'Qwen2.5-72B Backup', 'mod_qwen25_72b', 'gpu_c02_01', 'http://10.0.3.102:8080', 'active', 1, 50, 50, 160, 0, 1, 2),
('ep_llama_prod', 'Llama-405B Production', 'mod_llama3_405b', 'gpu_b01_01', 'http://10.0.2.101:8080', 'active', 4, 200, 80, 120, 1, 2, 8),
('ep_deepseek_prod', 'DeepSeek-V3 API', 'mod_deepseek_v3', 'gpu_b02_01', 'http://10.0.2.102:8080', 'active', 4, 150, 60, 150, 1, 2, 8),
('ep_starcoder', 'StarCoder2 CodeGen', 'mod_starcoder2_15b', 'gpu_c01_03', 'http://10.0.3.101:8081', 'active', 1, 30, 25, 300, 0, 1, 2),
('ep_whisper', 'Whisper-v3 Transcription', 'mod_whisper_v3', 'gpu_c02_03', 'http://10.0.3.102:8081', 'active', 1, 20, 100, 50, 0, 1, 2),
('ep_sd3', 'SD3 Image Gen', 'mod_stable_diffusion_3', 'gpu_c01_04', 'http://10.0.3.101:8082', 'inactive', 1, 10, 2000, 5, 0, 1, 2),
('ep_gpt4o_proxy', 'GPT-4o Proxy', 'mod_gpt4o', NULL, 'https://api.openai.com/v1', 'active', 1, 500, 350, 80, 0, 1, 1),
('ep_embed_e5', 'E5 Embedding Service', 'mod_embed_e5', 'gpu_c02_04', 'http://10.0.3.102:8083', 'active', 1, 200, 10, 500, 0, 1, 2);

-- =============================================
-- 9. 任务 (jobs)
-- =============================================
INSERT INTO jobs (id, user_id, org_id, name, type, status, priority, gpu_count, gpu_ids, node_ids, model_id, container_image, command, working_dir, env_vars, requested_memory_gb, requested_cpu_count, requested_duration_hours, started_at, finished_at, progress, cost) VALUES
('job_001', 'usr_nv_zhang', 'org_nvidia_pilot', 'Llama-405B Pretrain Phase2', 'training', 'running', 9, 16, '["gpu_b01_01","gpu_b01_02","gpu_b01_03","gpu_b01_04","gpu_b01_05","gpu_b01_06","gpu_b01_07","gpu_b01_08","gpu_b02_01","gpu_b02_02","gpu_b02_03","gpu_b02_04","gpu_b02_05","gpu_b02_06","gpu_b02_07","gpu_b02_08"]', '["node_b01","node_b02"]', 'mod_llama3_405b', 'nvcr.io/nvidia/pytorch:24.04-py3', 'python -m torch.distributed.run --nproc_per_node=8 train.py --config phase2.yaml', '/workspace/llama-p2', '{"NCCL_IB_DISABLE":"0","CUDA_VISIBLE_DEVICES":"0,1,2,3,4,5,6,7"}', 1280, 128, 72, unixepoch() - 86400, NULL, 35.5, 4200.00),
('job_002', 'usr_dm_sarah', 'org_deepmind_lab', 'DeepSeek-V3 SFT', 'fine_tuning', 'running', 8, 8, '["gpu_b03_01","gpu_b03_02","gpu_b03_03","gpu_b03_04","gpu_b03_05","gpu_b03_06","gpu_b03_07","gpu_b03_08"]', '["node_b03"]', 'mod_deepseek_v3', 'nvcr.io/nvidia/pytorch:24.04-py3', 'python sft.py --model deepseek-v3 --data sft_data.json', '/workspace/deepseek-sft', '{"CUDA_VISIBLE_DEVICES":"0,1,2,3,4,5,6,7"}', 640, 64, 48, unixepoch() - 43200, NULL, 62.0, 2880.00),
('job_003', 'usr_sa_emma', 'org_startup_ai', 'Code Model Eval', 'benchmark', 'completed', 5, 2, '["gpu_c01_01","gpu_c01_02"]', '["node_c01"]', 'mod_starcoder2_15b', 'startupai/eval:latest', 'python eval.py --benchmark humaneval', '/workspace/eval', '{}', 64, 8, 4, unixepoch() - 172800, unixepoch() - 158400, 100, 12.50),
('job_004', 'usr_edu_prof', 'org_edu_university', 'Multimodal Pretrain', 'training', 'queued', 6, 8, '[]', '[]', 'mod_vlm_llava', 'pytorch/pytorch:2.2.0-cuda12.1-devel', 'python pretrain.py --data laion', '/workspace/vlm', '{}', 640, 64, 168, NULL, NULL, 0, 0),
('job_005', 'usr_nv_li', 'org_nvidia_pilot', 'A100 Burn-in Test', 'benchmark', 'running', 7, 8, '["gpu_a01_01","gpu_a01_02","gpu_a01_03","gpu_a01_04","gpu_a01_05","gpu_a01_06","gpu_a01_07","gpu_a01_08"]', '["node_a01"]', NULL, 'nvcr.io/nvidia/cuda:12.3.0-devel-ubuntu22.04', 'stress_test --duration 24h --memory 80gb', '/workspace/burnin', '{}', 640, 64, 24, unixepoch() - 3600, NULL, 5.0, 96.00),
('job_006', 'usr_dm_alex', 'org_deepmind_lab', 'Dataset Processing', 'data_processing', 'completed', 4, 4, '["gpu_c02_01","gpu_c02_02","gpu_c02_03","gpu_c02_04"]', '["node_c02"]', NULL, 'deepmind/data-proc:v2', 'python process.py --input s3://dataset/', '/workspace/data', '{}', 128, 16, 12, unixepoch() - 259200, unixepoch() - 216000, 100, 48.00),
('job_007', 'usr_sa_chen', 'org_startup_api', 'Dev Environment', 'development', 'running', 3, 1, '["gpu_c01_03"]', '["node_c01"]', NULL, 'ubuntu:22.04', '/bin/bash', '/workspace/dev', '{}', 32, 4, 168, unixepoch() - 604800, NULL, 0, 84.00),
('job_008', 'usr_edu_phd', 'org_edu_university', 'Paper Reproduction', 'training', 'paused', 5, 4, '["gpu_c01_01","gpu_c01_02","gpu_c01_03","gpu_c01_04"]', '["node_c01"]', 'mod_qwen25_72b', 'pytorch/pytorch:2.2.0-cuda12.1-devel', 'python train.py --config paper.yaml', '/workspace/paper', '{}', 256, 32, 72, unixepoch() - 432000, NULL, 22.0, 66.00);

-- =============================================
-- 10. 指标 (metrics) - 最近24小时，每5分钟一个点
-- =============================================
INSERT INTO metrics (id, gpu_id, timestamp, utilization, memory_used_gb, memory_total_gb, temperature, power_watt, fan_speed, pcie_throughput, nvlink_bandwidth, ecc_errors, xid_errors)
SELECT 
  'metric_' || g.id || '_' || CAST(t.num AS TEXT),
  g.id,
  unixepoch() - (288 - t.num) * 300,
  CASE g.status 
    WHEN 'online' THEN 70 + abs(random() % 30)
    WHEN 'maintenance' THEN 0
    WHEN 'fault' THEN 0
    ELSE abs(random() % 10)
  END,
  CASE g.status WHEN 'online' THEN g.memory_gb * 0.6 + abs(random() % 20) ELSE 0 END,
  g.memory_gb,
  CASE g.status WHEN 'online' THEN 55 + abs(random() % 30) ELSE 25 END,
  CASE g.status WHEN 'online' THEN g.power_watt * 0.5 + abs(random() % 100) ELSE 0 END,
  CASE g.status WHEN 'online' THEN 50 + abs(random() % 40) ELSE 0 END,
  CASE g.status WHEN 'online' THEN 20 + abs(random() % 10) ELSE 0 END,
  CASE WHEN g.nvlink_bandwidth > 0 AND g.status = 'online' THEN g.nvlink_bandwidth * 0.7 + abs(random() % 100) ELSE 0 END,
  CASE WHEN abs(random() % 1000) = 0 THEN 1 ELSE 0 END,
  0
FROM gpu_devices g
CROSS JOIN (SELECT 1 AS num UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6
            UNION SELECT 7 UNION SELECT 8 UNION SELECT 9 UNION SELECT 10 UNION SELECT 11 UNION SELECT 12
            UNION SELECT 13 UNION SELECT 14 UNION SELECT 15 UNION SELECT 16 UNION SELECT 17 UNION SELECT 18
            UNION SELECT 19 UNION SELECT 20 UNION SELECT 21 UNION SELECT 22 UNION SELECT 23 UNION SELECT 24
            UNION SELECT 25 UNION SELECT 26 UNION SELECT 27 UNION SELECT 28 UNION SELECT 29 UNION SELECT 30
            UNION SELECT 31 UNION SELECT 32 UNION SELECT 33 UNION SELECT 34 UNION SELECT 35 UNION SELECT 36
            UNION SELECT 37 UNION SELECT 38 UNION SELECT 39 UNION SELECT 40 UNION SELECT 41 UNION SELECT 42
            UNION SELECT 43 UNION SELECT 44 UNION SELECT 45 UNION SELECT 46 UNION SELECT 47 UNION SELECT 48
            UNION SELECT 49 UNION SELECT 50 UNION SELECT 51 UNION SELECT 52 UNION SELECT 53 UNION SELECT 54
            UNION SELECT 55 UNION SELECT 56 UNION SELECT 57 UNION SELECT 58 UNION SELECT 59 UNION SELECT 60
            UNION SELECT 61 UNION SELECT 62 UNION SELECT 63 UNION SELECT 64 UNION SELECT 65 UNION SELECT 66
            UNION SELECT 67 UNION SELECT 68 UNION SELECT 69 UNION SELECT 70 UNION SELECT 71 UNION SELECT 72
            UNION SELECT 73 UNION SELECT 74 UNION SELECT 75 UNION SELECT 76 UNION SELECT 77 UNION SELECT 78
            UNION SELECT 79 UNION SELECT 80 UNION SELECT 81 UNION SELECT 82 UNION SELECT 83 UNION SELECT 84
            UNION SELECT 85 UNION SELECT 86 UNION SELECT 87 UNION SELECT 88 UNION SELECT 89 UNION SELECT 90
            UNION SELECT 91 UNION SELECT 92 UNION SELECT 93 UNION SELECT 94 UNION SELECT 95 UNION SELECT 96
            UNION SELECT 97 UNION SELECT 98 UNION SELECT 99 UNION SELECT 100 UNION SELECT 101 UNION SELECT 102
            UNION SELECT 103 UNION SELECT 104 UNION SELECT 105 UNION SELECT 106 UNION SELECT 107 UNION SELECT 108
            UNION SELECT 109 UNION SELECT 110 UNION SELECT 111 UNION SELECT 112 UNION SELECT 113 UNION SELECT 114
            UNION SELECT 115 UNION SELECT 116 UNION SELECT 117 UNION SELECT 118 UNION SELECT 119 UNION SELECT 120
            UNION SELECT 121 UNION SELECT 122 UNION SELECT 123 UNION SELECT 124 UNION SELECT 125 UNION SELECT 126
            UNION SELECT 127 UNION SELECT 128 UNION SELECT 129 UNION SELECT 130 UNION SELECT 131 UNION SELECT 132
            UNION SELECT 133 UNION SELECT 134 UNION SELECT 135 UNION SELECT 136 UNION SELECT 137 UNION SELECT 138
            UNION SELECT 139 UNION SELECT 140 UNION SELECT 141 UNION SELECT 142 UNION SELECT 143 UNION SELECT 144
            UNION SELECT 145 UNION SELECT 146 UNION SELECT 147 UNION SELECT 148 UNION SELECT 149 UNION SELECT 150
            UNION SELECT 151 UNION SELECT 152 UNION SELECT 153 UNION SELECT 154 UNION SELECT 155 UNION SELECT 156
            UNION SELECT 157 UNION SELECT 158 UNION SELECT 159 UNION SELECT 160 UNION SELECT 161 UNION SELECT 162
            UNION SELECT 163 UNION SELECT 164 UNION SELECT 165 UNION SELECT 166 UNION SELECT 167 UNION SELECT 168
            UNION SELECT 169 UNION SELECT 170 UNION SELECT 171 UNION SELECT 172 UNION SELECT 173 UNION SELECT 174
            UNION SELECT 175 UNION SELECT 176 UNION SELECT 177 UNION SELECT 178 UNION SELECT 179 UNION SELECT 180
            UNION SELECT 181 UNION SELECT 182 UNION SELECT 183 UNION SELECT 184 UNION SELECT 185 UNION SELECT 186
            UNION SELECT 187 UNION SELECT 188 UNION SELECT 189 UNION SELECT 190 UNION SELECT 191 UNION SELECT 192
            UNION SELECT 193 UNION SELECT 194 UNION SELECT 195 UNION SELECT 196 UNION SELECT 197 UNION SELECT 198
            UNION SELECT 199 UNION SELECT 200 UNION SELECT 201 UNION SELECT 202 UNION SELECT 203 UNION SELECT 204
            UNION SELECT 205 UNION SELECT 206 UNION SELECT 207 UNION SELECT 208 UNION SELECT 209 UNION SELECT 210
            UNION SELECT 211 UNION SELECT 212 UNION SELECT 213 UNION SELECT 214 UNION SELECT 215 UNION SELECT 216
            UNION SELECT 217 UNION SELECT 218 UNION SELECT 219 UNION SELECT 220 UNION SELECT 221 UNION SELECT 222
            UNION SELECT 223 UNION SELECT 224 UNION SELECT 225 UNION SELECT 226 UNION SELECT 227 UNION SELECT 228
            UNION SELECT 229 UNION SELECT 230 UNION SELECT 231 UNION SELECT 232 UNION SELECT 233 UNION SELECT 234
            UNION SELECT 235 UNION SELECT 236 UNION SELECT 237 UNION SELECT 238 UNION SELECT 239 UNION SELECT 240
            UNION SELECT 241 UNION SELECT 242 UNION SELECT 243 UNION SELECT 244 UNION SELECT 245 UNION SELECT 246
            UNION SELECT 247 UNION SELECT 248 UNION SELECT 249 UNION SELECT 250 UNION SELECT 251 UNION SELECT 252
            UNION SELECT 253 UNION SELECT 254 UNION SELECT 255 UNION SELECT 256 UNION SELECT 257 UNION SELECT 258
            UNION SELECT 259 UNION SELECT 260 UNION SELECT 261 UNION SELECT 262 UNION SELECT 263 UNION SELECT 264
            UNION SELECT 265 UNION SELECT 266 UNION SELECT 267 UNION SELECT 268 UNION SELECT 269 UNION SELECT 270
            UNION SELECT 271 UNION SELECT 272 UNION SELECT 273 UNION SELECT 274 UNION SELECT 275 UNION SELECT 276
            UNION SELECT 277 UNION SELECT 278 UNION SELECT 279 UNION SELECT 280 UNION SELECT 281 UNION SELECT 282
            UNION SELECT 283 UNION SELECT 284 UNION SELECT 285 UNION SELECT 286 UNION SELECT 287 UNION SELECT 288
) t
WHERE g.status = 'online';

-- =============================================
-- 11. Token用量 (token_usage)
-- =============================================
INSERT INTO token_usage (id, endpoint_id, user_id, org_id, model_id, prompt_tokens, completion_tokens, total_tokens, latency_ms, cost, timestamp)
SELECT 
  'tu_' || CAST(t.num AS TEXT),
  'ep_qwen_prod',
  'usr_sa_chen',
  'org_startup_ai',
  'mod_qwen25_72b',
  500 + abs(random() % 2000),
  200 + abs(random() % 1500),
  0,
  30 + abs(random() % 50),
  0.001 + (abs(random() % 100) / 10000.0),
  unixepoch() - t.num * 60
FROM (SELECT 1 AS num UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6
      UNION SELECT 7 UNION SELECT 8 UNION SELECT 9 UNION SELECT 10 UNION SELECT 11 UNION SELECT 12
      UNION SELECT 13 UNION SELECT 14 UNION SELECT 15 UNION SELECT 16 UNION SELECT 17 UNION SELECT 18
      UNION SELECT 19 UNION SELECT 20 UNION SELECT 21 UNION SELECT 22 UNION SELECT 23 UNION SELECT 24
      UNION SELECT 25 UNION SELECT 26 UNION SELECT 27 UNION SELECT 28 UNION SELECT 29 UNION SELECT 30
      UNION SELECT 31 UNION SELECT 32 UNION SELECT 33 UNION SELECT 34 UNION SELECT 35 UNION SELECT 36
      UNION SELECT 37 UNION SELECT 38 UNION SELECT 39 UNION SELECT 40 UNION SELECT 41 UNION SELECT 42
      UNION SELECT 43 UNION SELECT 44 UNION SELECT 45 UNION SELECT 46 UNION SELECT 47 UNION SELECT 48
      UNION SELECT 49 UNION SELECT 50 UNION SELECT 51 UNION SELECT 52 UNION SELECT 53 UNION SELECT 54
      UNION SELECT 55 UNION SELECT 56 UNION SELECT 57 UNION SELECT 58 UNION SELECT 59 UNION SELECT 60
) t;

-- Update total_tokens
UPDATE token_usage SET total_tokens = prompt_tokens + completion_tokens;

-- =============================================
-- 12. 用量记录 (usage_records)
-- =============================================
INSERT INTO usage_records (id, job_id, user_id, org_id, gpu_id, start_time, end_time, gpu_type, rate_per_hour, total_cost) VALUES
('ur_001', 'job_001', 'usr_nv_zhang', 'org_nvidia_pilot', 'gpu_b01_01', unixepoch() - 86400, NULL, 'H100-SXM5-80GB', 2.50, 60.00),
('ur_002', 'job_001', 'usr_nv_zhang', 'org_nvidia_pilot', 'gpu_b01_02', unixepoch() - 86400, NULL, 'H100-SXM5-80GB', 2.50, 60.00),
('ur_003', 'job_002', 'usr_dm_sarah', 'org_deepmind_lab', 'gpu_b03_01', unixepoch() - 43200, NULL, 'H100-SXM5-80GB', 2.50, 30.00),
('ur_004', 'job_003', 'usr_sa_emma', 'org_startup_ai', 'gpu_c01_01', unixepoch() - 172800, unixepoch() - 158400, 'L40S', 1.25, 5.00),
('ur_005', 'job_005', 'usr_nv_li', 'org_nvidia_pilot', 'gpu_a01_01', unixepoch() - 3600, NULL, 'A100-SXM4-80GB', 1.80, 3.60),
('ur_006', 'job_006', 'usr_dm_alex', 'org_deepmind_lab', 'gpu_c02_01', unixepoch() - 259200, unixepoch() - 216000, 'L40S', 1.25, 15.00),
('ur_007', 'job_007', 'usr_sa_chen', 'org_startup_ai', 'gpu_c01_03', unixepoch() - 604800, NULL, 'L40S', 1.25, 84.00),
('ur_008', 'job_008', 'usr_edu_phd', 'org_edu_university', 'gpu_c01_01', unixepoch() - 432000, NULL, 'L40S', 1.25, 66.00);

-- =============================================
-- 13. 计费费率 (billing_rates)
-- =============================================
INSERT INTO billing_rates (id, gpu_model, rate_per_hour, rate_per_1k_tokens, billing_unit, effective_from, effective_to) VALUES
('rate_a100', 'A100-SXM4-80GB', 1.80, NULL, 'gpu_hour', unixepoch() - 365*86400, NULL),
('rate_h100', 'H100-SXM5-80GB', 2.50, NULL, 'gpu_hour', unixepoch() - 365*86400, NULL),
('rate_l40s', 'L40S', 1.25, NULL, 'gpu_hour', unixepoch() - 180*86400, NULL),
('rate_qwen_api', 'Qwen2.5-72B', 0, 0.002, 'token', unixepoch() - 90*86400, NULL),
('rate_gpt4o_input', 'GPT-4o', 0, 0.005, 'token', unixepoch() - 365*86400, NULL),
('rate_gpt4o_output', 'GPT-4o', 0, 0.015, 'token', unixepoch() - 365*86400, NULL);

-- =============================================
-- 14. 账单 (bills)
-- =============================================
INSERT INTO bills (id, org_id, period_start, period_end, total_gpu_hours, total_tokens, total_requests, subtotal, discount, tax, total_cost, status, details) VALUES
('bill_nvidia_202606', 'org_nvidia_pilot', unixepoch() - 30*86400, unixepoch(), 4800, 0, 0, 10800.00, 540.00, 810.00, 11070.00, 'pending', '{"gpu_breakdown":{"H100":3840,"A100":960}}'),
('bill_deepmind_202606', 'org_deepmind_lab', unixepoch() - 30*86400, unixepoch(), 3200, 5000000, 25000, 8500.00, 425.00, 637.50, 8712.50, 'pending', '{"gpu_breakdown":{"H100":2800,"L40S":400}}'),
('bill_startup_202606', 'org_startup_ai', unixepoch() - 30*86400, unixepoch(), 480, 20000000, 150000, 1800.00, 0, 135.00, 1935.00, 'draft', '{"gpu_breakdown":{"L40S":480}}'),
('bill_edu_202606', 'org_edu_university', unixepoch() - 30*86400, unixepoch(), 720, 0, 0, 900.00, 90.00, 60.75, 870.75, 'draft', '{"gpu_breakdown":{"L40S":720}}'),
('bill_nvidia_202605', 'org_nvidia_pilot', unixepoch() - 60*86400, unixepoch() - 30*86400, 5200, 0, 0, 11700.00, 585.00, 877.50, 11992.50, 'paid', '{"gpu_breakdown":{"H100":4100,"A100":1100}}');

-- =============================================
-- 15. SLA策略 (sla_policies)
-- =============================================
INSERT INTO sla_policies (id, name, org_id, metric_name, threshold, unit, evaluation_window, penalty_description) VALUES
('sla_gpu_avail', 'GPU Availability SLA', NULL, 'gpu_uptime_percent', 99.5, 'percent', 'monthly', '每低于0.1%赔偿月度费用1%'),
('sla_job_wait', 'Job Queue Time SLA', NULL, 'max_queue_wait_minutes', 30, 'minutes', 'daily', '超时任务免收50%费用'),
('sla_inference_latency', 'Inference Latency SLA', 'org_startup_ai', 'p99_latency_ms', 100, 'ms', 'hourly', 'P99超100ms免收当次请求费'),
('sla_inference_throughput', 'Inference Throughput SLA', 'org_deepmind_lab', 'min_tokens_per_second', 100, 'tokens/s', 'hourly', '低于100TPS时自动扩容不收额外费用'),
('sla_support_response', 'Support Response SLA', NULL, 'first_response_minutes', 15, 'minutes', 'always', '15分钟内未响应赔偿$100');

-- =============================================
-- 16. SLA违规 (sla_violations)
-- =============================================
INSERT INTO sla_violations (id, sla_policy_id, org_id, violation_time, actual_value, threshold_value, duration_seconds, resolved, resolved_at, penalty_applied) VALUES
('sv_001', 'sla_gpu_avail', 'org_nvidia_pilot', unixepoch() - 86400 * 5, 99.2, 99.5, 3600, 1, unixepoch() - 86400 * 4, 500.00),
('sv_002', 'sla_job_wait', 'org_deepmind_lab', unixepoch() - 86400 * 3, 45, 30, 900, 1, unixepoch() - 86400 * 3 + 1800, 25.00),
('sv_003', 'sla_inference_latency', 'org_startup_ai', unixepoch() - 3600 * 6, 150, 100, 600, 0, NULL, 0),
('sv_004', 'sla_gpu_avail', 'org_edu_university', unixepoch() - 86400 * 10, 98.8, 99.5, 7200, 1, unixepoch() - 86400 * 9, 300.00);

-- =============================================
-- 17. 告警 (alerts)
-- =============================================
INSERT INTO alerts (id, gpu_id, node_id, type, severity, message, value, threshold, acknowledged, resolved, created_at) VALUES
('alert_001', 'gpu_b04_01', 'node_b04', 'fault', 'critical', 'GPU故障: H100-SXM5-80GB-25 在 node_b04 检测到硬件错误', NULL, NULL, 0, 0, unixepoch() - 7200),
('alert_002', 'gpu_b04_02', 'node_b04', 'offline', 'critical', 'GPU离线: H100-SXM5-80GB-26 在 node_b04 失去连接', NULL, NULL, 0, 0, unixepoch() - 7200),
('alert_003', 'gpu_b01_03', 'node_b01', 'temperature', 'warning', 'GPU温度过高: 82°C (阈值80°C)', 82, 80, 1, 0, unixepoch() - 1800),
('alert_004', 'gpu_a01_05', 'node_a01', 'ecc_error', 'warning', 'ECC错误增加: 检测到2个可纠正错误', 2, 0, 0, 0, unixepoch() - 3600),
('alert_005', NULL, 'node_b04', 'offline', 'critical', '节点 node_b04 离线，8个GPU不可用', NULL, NULL, 0, 0, unixepoch() - 7200),
('alert_006', 'gpu_c01_02', 'node_c01', 'utilization_low', 'info', 'GPU利用率持续低于10%: 可能空闲', 3, 10, 1, 1, unixepoch() - 86400),
('alert_007', 'gpu_b02_07', 'node_b02', 'memory', 'warning', 'GPU内存使用率超过90%: 72/80GB', 72, 72, 0, 0, unixepoch() - 600),
('alert_008', NULL, NULL, 'sla_violation', 'warning', 'SLA违规: 推理P99延迟150ms超过100ms阈值', 150, 100, 0, 0, unixepoch() - 3600 * 6);

-- =============================================
-- 18. 服务目录 (service_catalog)
-- =============================================
INSERT INTO service_catalog (id, name, description, service_type, gpu_model, unit_price, unit, billing_cycle, status, features) VALUES
('svc_a100_hourly', 'A100 80GB 按需', 'A100-SXM4-80GB 按需计费，适合训练和推理', 'gpu_hour', 'A100-SXM4-80GB', 1.80, 'GPU/小时', 'hourly', 'active', '["80GB HBM2e","600GB/s NVLink","IB网络"]'),
('svc_h100_hourly', 'H100 80GB 按需', 'H100-SXM5-80GB 按需计费，最新Hopper架构', 'gpu_hour', 'H100-SXM5-80GB', 2.50, 'GPU/小时', 'hourly', 'active', '["80GB HBM3","900GB/s NVLink","Transformer引擎"]'),
('svc_l40s_hourly', 'L40S 按需', 'L40S 按需计费，推理和图形渲染优化', 'gpu_hour', 'L40S', 1.25, 'GPU/小时', 'hourly', 'active', '["48GB GDDR6","第三代RT Core","DLSS 3"]'),
('svc_h100_dedicated', 'H100 专属节点', '整台HGX H100 8卡节点独占', 'dedicated_gpu', 'H100-SXM5-80GB', 180.00, '节点/天', 'daily', 'active', '["8x H100 SXM5","NVSwitch全互联","2TB/s双向带宽"]'),
('svc_qwen_api', 'Qwen2.5 API', '通义千问2.5-72B API服务', 'model_api', NULL, 0.002, '1K tokens', 'hourly', 'active', '["72B参数","128K上下文","FP8量化"]'),
('svc_llama_api', 'Llama 405B API', 'Llama 3.1 405B 推理API', 'model_api', NULL, 0.005, '1K tokens', 'hourly', 'active', '["405B参数","FP8量化","128K上下文"]'),
('svc_training_credit', '训练积分包', '预付费训练积分，9折优惠', 'training_credit', NULL, 900.00, '1000 GPU小时', 'monthly', 'active', '["适用于所有GPU型号","有效期12个月","优先排队"]'),
('svc_inference_ep', '推理端点托管', '托管式推理服务，自动扩缩容', 'inference_endpoint', NULL, 500.00, '端点/月', 'monthly', 'active', '["自动扩缩容","负载均衡","监控告警"]');

-- =============================================
-- 19. 订单 (orders)
-- =============================================
INSERT INTO orders (id, org_id, service_id, quantity, unit_price, total_price, status, start_date, end_date) VALUES
('ord_001', 'org_nvidia_pilot', 'svc_h100_dedicated', 3, 180.00, 540.00, 'active', unixepoch() - 15*86400, unixepoch() + 15*86400),
('ord_002', 'org_deepmind_lab', 'svc_h100_hourly', 1000, 2.50, 2500.00, 'active', unixepoch() - 30*86400, unixepoch() + 30*86400),
('ord_003', 'org_startup_ai', 'svc_qwen_api', 10000000, 0.002, 20000.00, 'active', unixepoch() - 10*86400, unixepoch() + 20*86400),
('ord_004', 'org_edu_university', 'svc_training_credit', 2, 900.00, 1800.00, 'active', unixepoch() - 60*86400, unixepoch() + 300*86400),
('ord_005', 'org_nvidia_pilot', 'svc_a100_hourly', 500, 1.80, 900.00, 'completed', unixepoch() - 45*86400, unixepoch() - 15*86400),
('ord_006', 'org_startup_ai', 'svc_l40s_hourly', 200, 1.25, 250.00, 'pending', unixepoch() + 86400, unixepoch() + 31*86400);
