-- 添加昇腾910B (128卡集群) 和 昇腾910C (384卡超节点)

-- =============================================
-- 1. 节点 (nodes) - 昇腾集群
-- =============================================
-- 910B: 16台节点 × 8卡 = 128卡
INSERT INTO nodes (id, name, cpu_model, cpu_count, ram_gb, ib_ip, management_ip, rack_location, status, gpu_count) VALUES
('node_910b_01', 'Ascend-910B-01', 'Kunpeng 920', 128, 1024, '10.1.1.101', '192.168.10.101', 'Rack-D01-U05', 'online', 8),
('node_910b_02', 'Ascend-910B-02', 'Kunpeng 920', 128, 1024, '10.1.1.102', '192.168.10.102', 'Rack-D01-U07', 'online', 8),
('node_910b_03', 'Ascend-910B-03', 'Kunpeng 920', 128, 1024, '10.1.1.103', '192.168.10.103', 'Rack-D01-U09', 'online', 8),
('node_910b_04', 'Ascend-910B-04', 'Kunpeng 920', 128, 1024, '10.1.1.104', '192.168.10.104', 'Rack-D01-U11', 'online', 8),
('node_910b_05', 'Ascend-910B-05', 'Kunpeng 920', 128, 1024, '10.1.1.105', '192.168.10.105', 'Rack-D01-U13', 'online', 8),
('node_910b_06', 'Ascend-910B-06', 'Kunpeng 920', 128, 1024, '10.1.1.106', '192.168.10.106', 'Rack-D01-U15', 'online', 8),
('node_910b_07', 'Ascend-910B-07', 'Kunpeng 920', 128, 1024, '10.1.1.107', '192.168.10.107', 'Rack-D01-U17', 'online', 8),
('node_910b_08', 'Ascend-910B-08', 'Kunpeng 920', 128, 1024, '10.1.1.108', '192.168.10.108', 'Rack-D01-U19', 'online', 8),
('node_910b_09', 'Ascend-910B-09', 'Kunpeng 920', 128, 1024, '10.1.1.109', '192.168.10.109', 'Rack-D02-U05', 'online', 8),
('node_910b_10', 'Ascend-910B-10', 'Kunpeng 920', 128, 1024, '10.1.1.110', '192.168.10.110', 'Rack-D02-U07', 'online', 8),
('node_910b_11', 'Ascend-910B-11', 'Kunpeng 920', 128, 1024, '10.1.1.111', '192.168.10.111', 'Rack-D02-U09', 'online', 8),
('node_910b_12', 'Ascend-910B-12', 'Kunpeng 920', 128, 1024, '10.1.1.112', '192.168.10.112', 'Rack-D02-U11', 'online', 8),
('node_910b_13', 'Ascend-910B-13', 'Kunpeng 920', 128, 1024, '10.1.1.113', '192.168.10.113', 'Rack-D02-U13', 'online', 8),
('node_910b_14', 'Ascend-910B-14', 'Kunpeng 920', 128, 1024, '10.1.1.114', '192.168.10.114', 'Rack-D02-U15', 'online', 8),
('node_910b_15', 'Ascend-910B-15', 'Kunpeng 920', 128, 1024, '10.1.1.115', '192.168.10.115', 'Rack-D02-U17', 'online', 8),
('node_910b_16', 'Ascend-910B-16', 'Kunpeng 920', 128, 1024, '10.1.1.116', '192.168.10.116', 'Rack-D02-U19', 'online', 8);

-- 910C: 48台节点 × 8卡 = 384卡 (超节点)
INSERT INTO nodes (id, name, cpu_model, cpu_count, ram_gb, ib_ip, management_ip, rack_location, status, gpu_count) VALUES
('node_910c_01', 'Ascend-910C-01', 'Kunpeng 920B', 192, 2048, '10.2.1.101', '192.168.20.101', 'Rack-E01-U03', 'online', 8),
('node_910c_02', 'Ascend-910C-02', 'Kunpeng 920B', 192, 2048, '10.2.1.102', '192.168.20.102', 'Rack-E01-U05', 'online', 8),
('node_910c_03', 'Ascend-910C-03', 'Kunpeng 920B', 192, 2048, '10.2.1.103', '192.168.20.103', 'Rack-E01-U07', 'online', 8),
('node_910c_04', 'Ascend-910C-04', 'Kunpeng 920B', 192, 2048, '10.2.1.104', '192.168.20.104', 'Rack-E01-U09', 'online', 8),
('node_910c_05', 'Ascend-910C-05', 'Kunpeng 920B', 192, 2048, '10.2.1.105', '192.168.20.105', 'Rack-E01-U11', 'online', 8),
('node_910c_06', 'Ascend-910C-06', 'Kunpeng 920B', 192, 2048, '10.2.1.106', '192.168.20.106', 'Rack-E01-U13', 'online', 8),
('node_910c_07', 'Ascend-910C-07', 'Kunpeng 920B', 192, 2048, '10.2.1.107', '192.168.20.107', 'Rack-E01-U15', 'online', 8),
('node_910c_08', 'Ascend-910C-08', 'Kunpeng 920B', 192, 2048, '10.2.1.108', '192.168.20.108', 'Rack-E01-U17', 'online', 8),
('node_910c_09', 'Ascend-910C-09', 'Kunpeng 920B', 192, 2048, '10.2.1.109', '192.168.20.109', 'Rack-E02-U03', 'online', 8),
('node_910c_10', 'Ascend-910C-10', 'Kunpeng 920B', 192, 2048, '10.2.1.110', '192.168.20.110', 'Rack-E02-U05', 'online', 8),
('node_910c_11', 'Ascend-910C-11', 'Kunpeng 920B', 192, 2048, '10.2.1.111', '192.168.20.111', 'Rack-E02-U07', 'online', 8),
('node_910c_12', 'Ascend-910C-12', 'Kunpeng 920B', 192, 2048, '10.2.1.112', '192.168.20.112', 'Rack-E02-U09', 'online', 8),
('node_910c_13', 'Ascend-910C-13', 'Kunpeng 920B', 192, 2048, '10.2.1.113', '192.168.20.113', 'Rack-E02-U11', 'online', 8),
('node_910c_14', 'Ascend-910C-14', 'Kunpeng 920B', 192, 2048, '10.2.1.114', '192.168.20.114', 'Rack-E02-U13', 'online', 8),
('node_910c_15', 'Ascend-910C-15', 'Kunpeng 920B', 192, 2048, '10.2.1.115', '192.168.20.115', 'Rack-E02-U15', 'online', 8),
('node_910c_16', 'Ascend-910C-16', 'Kunpeng 920B', 192, 2048, '10.2.1.116', '192.168.20.116', 'Rack-E02-U17', 'online', 8),
('node_910c_17', 'Ascend-910C-17', 'Kunpeng 920B', 192, 2048, '10.2.1.117', '192.168.20.117', 'Rack-E03-U03', 'online', 8),
('node_910c_18', 'Ascend-910C-18', 'Kunpeng 920B', 192, 2048, '10.2.1.118', '192.168.20.118', 'Rack-E03-U05', 'online', 8),
('node_910c_19', 'Ascend-910C-19', 'Kunpeng 920B', 192, 2048, '10.2.1.119', '192.168.20.119', 'Rack-E03-U07', 'online', 8),
('node_910c_20', 'Ascend-910C-20', 'Kunpeng 920B', 192, 2048, '10.2.1.120', '192.168.20.120', 'Rack-E03-U09', 'online', 8),
('node_910c_21', 'Ascend-910C-21', 'Kunpeng 920B', 192, 2048, '10.2.1.121', '192.168.20.121', 'Rack-E03-U11', 'online', 8),
('node_910c_22', 'Ascend-910C-22', 'Kunpeng 920B', 192, 2048, '10.2.1.122', '192.168.20.122', 'Rack-E03-U13', 'online', 8),
('node_910c_23', 'Ascend-910C-23', 'Kunpeng 920B', 192, 2048, '10.2.1.123', '192.168.20.123', 'Rack-E03-U15', 'online', 8),
('node_910c_24', 'Ascend-910C-24', 'Kunpeng 920B', 192, 2048, '10.2.1.124', '192.168.20.124', 'Rack-E03-U17', 'online', 8),
('node_910c_25', 'Ascend-910C-25', 'Kunpeng 920B', 192, 2048, '10.2.1.125', '192.168.20.125', 'Rack-E04-U03', 'online', 8),
('node_910c_26', 'Ascend-910C-26', 'Kunpeng 920B', 192, 2048, '10.2.1.126', '192.168.20.126', 'Rack-E04-U05', 'online', 8),
('node_910c_27', 'Ascend-910C-27', 'Kunpeng 920B', 192, 2048, '10.2.1.127', '192.168.20.127', 'Rack-E04-U07', 'online', 8),
('node_910c_28', 'Ascend-910C-28', 'Kunpeng 920B', 192, 2048, '10.2.1.128', '192.168.20.128', 'Rack-E04-U09', 'online', 8),
('node_910c_29', 'Ascend-910C-29', 'Kunpeng 920B', 192, 2048, '10.2.1.129', '192.168.20.129', 'Rack-E04-U11', 'online', 8),
('node_910c_30', 'Ascend-910C-30', 'Kunpeng 920B', 192, 2048, '10.2.1.130', '192.168.20.130', 'Rack-E04-U13', 'online', 8),
('node_910c_31', 'Ascend-910C-31', 'Kunpeng 920B', 192, 2048, '10.2.1.131', '192.168.20.131', 'Rack-E04-U15', 'online', 8),
('node_910c_32', 'Ascend-910C-32', 'Kunpeng 920B', 192, 2048, '10.2.1.132', '192.168.20.132', 'Rack-E04-U17', 'online', 8),
('node_910c_33', 'Ascend-910C-33', 'Kunpeng 920B', 192, 2048, '10.2.1.133', '192.168.20.133', 'Rack-E05-U03', 'online', 8),
('node_910c_34', 'Ascend-910C-34', 'Kunpeng 920B', 192, 2048, '10.2.1.134', '192.168.20.134', 'Rack-E05-U05', 'online', 8),
('node_910c_35', 'Ascend-910C-35', 'Kunpeng 920B', 192, 2048, '10.2.1.135', '192.168.20.135', 'Rack-E05-U07', 'online', 8),
('node_910c_36', 'Ascend-910C-36', 'Kunpeng 920B', 192, 2048, '10.2.1.136', '192.168.20.136', 'Rack-E05-U09', 'online', 8),
('node_910c_37', 'Ascend-910C-37', 'Kunpeng 920B', 192, 2048, '10.2.1.137', '192.168.20.137', 'Rack-E05-U11', 'online', 8),
('node_910c_38', 'Ascend-910C-38', 'Kunpeng 920B', 192, 2048, '10.2.1.138', '192.168.20.138', 'Rack-E05-U13', 'online', 8),
('node_910c_39', 'Ascend-910C-39', 'Kunpeng 920B', 192, 2048, '10.2.1.139', '192.168.20.139', 'Rack-E05-U15', 'online', 8),
('node_910c_40', 'Ascend-910C-40', 'Kunpeng 920B', 192, 2048, '10.2.1.140', '192.168.20.140', 'Rack-E05-U17', 'online', 8),
('node_910c_41', 'Ascend-910C-41', 'Kunpeng 920B', 192, 2048, '10.2.1.141', '192.168.20.141', 'Rack-E06-U03', 'online', 8),
('node_910c_42', 'Ascend-910C-42', 'Kunpeng 920B', 192, 2048, '10.2.1.142', '192.168.20.142', 'Rack-E06-U05', 'online', 8),
('node_910c_43', 'Ascend-910C-43', 'Kunpeng 920B', 192, 2048, '10.2.1.143', '192.168.20.143', 'Rack-E06-U07', 'online', 8),
('node_910c_44', 'Ascend-910C-44', 'Kunpeng 920B', 192, 2048, '10.2.1.144', '192.168.20.144', 'Rack-E06-U09', 'online', 8),
('node_910c_45', 'Ascend-910C-45', 'Kunpeng 920B', 192, 2048, '10.2.1.145', '192.168.20.145', 'Rack-E06-U11', 'online', 8),
('node_910c_46', 'Ascend-910C-46', 'Kunpeng 920B', 192, 2048, '10.2.1.146', '192.168.20.146', 'Rack-E06-U13', 'online', 8),
('node_910c_47', 'Ascend-910C-47', 'Kunpeng 920B', 192, 2048, '10.2.1.147', '192.168.20.147', 'Rack-E06-U15', 'online', 8),
('node_910c_48', 'Ascend-910C-48', 'Kunpeng 920B', 192, 2048, '10.2.1.148', '192.168.20.148', 'Rack-E06-U17', 'online', 8);

-- =============================================
-- 2. GPU设备 (gpu_devices) - 昇腾910B 128卡
-- =============================================
INSERT INTO gpu_devices (id, name, model, manufacturer, memory_gb, compute_capability, power_watt, nvlink_bandwidth, node_id, status, rack_location, purchase_date, warranty_expire)
SELECT 
  'gpu_910b_' || SUBSTR('0' || CAST((ROW_NUMBER() OVER ()) AS TEXT), -3, 3),
  'Ascend-910B-64GB-' || SUBSTR('0' || CAST((ROW_NUMBER() OVER ()) AS TEXT), -3, 3),
  'Ascend-910B',
  'Huawei',
  64,
  NULL,
  310,
  300,
  'node_910b_' || SUBSTR('0' || CAST(1 + ((ROW_NUMBER() OVER ()) - 1) / 8 AS TEXT), -2, 2),
  'online',
  'D01-' || SUBSTR('0' || CAST(1 + ((ROW_NUMBER() OVER ()) - 1) / 8 AS TEXT), -2, 2) || '-SLOT' || CAST((ROW_NUMBER() OVER () - 1) % 8 AS TEXT),
  '2025-01-15',
  '2028-01-15'
FROM generate_series(1, 128);

-- =============================================
-- 3. GPU设备 (gpu_devices) - 昇腾910C 384卡
-- =============================================
INSERT INTO gpu_devices (id, name, model, manufacturer, memory_gb, compute_capability, power_watt, nvlink_bandwidth, node_id, status, rack_location, purchase_date, warranty_expire)
SELECT 
  'gpu_910c_' || SUBSTR('00' || CAST((ROW_NUMBER() OVER ()) AS TEXT), -3, 3),
  'Ascend-910C-128GB-' || SUBSTR('00' || CAST((ROW_NUMBER() OVER ()) AS TEXT), -3, 3),
  'Ascend-910C',
  'Huawei',
  128,
  NULL,
  550,
  500,
  'node_910c_' || SUBSTR('0' || CAST(1 + ((ROW_NUMBER() OVER ()) - 1) / 8 AS TEXT), -2, 2),
  'online',
  'E0' || CAST(1 + ((ROW_NUMBER() OVER ()) - 1) / 16 AS TEXT) || '-' || SUBSTR('0' || CAST(1 + ((ROW_NUMBER() OVER ()) - 1) / 8 AS TEXT), -2, 2) || '-SLOT' || CAST((ROW_NUMBER() OVER () - 1) % 8 AS TEXT),
  '2025-06-01',
  '2028-06-01'
FROM generate_series(1, 384);

-- =============================================
-- 4. 资源池 (resource_pools) - 昇腾集群
-- =============================================
INSERT INTO resource_pools (id, name, description, gpu_ids, network_type, status) VALUES
('pool_910b_cluster', '昇腾910B 训练集群', '128卡昇腾910B，64GB，国产AI训练集群', 
 (SELECT json_group_array(id) FROM gpu_devices WHERE model = 'Ascend-910B'),
 'HCCS', 'active'),
('pool_910c_super', '昇腾910C 超节点', '384卡昇腾910C，128GB，超节点全互联', 
 (SELECT json_group_array(id) FROM gpu_devices WHERE model = 'Ascend-910C'),
 'HCCS', 'active');

-- =============================================
-- 5. 计费费率 (billing_rates) - 昇腾
-- =============================================
INSERT INTO billing_rates (id, gpu_model, rate_per_hour, rate_per_1k_tokens, billing_unit, effective_from, effective_to) VALUES
('rate_910b', 'Ascend-910B', 1.20, NULL, 'gpu_hour', unixepoch(), NULL),
('rate_910c', 'Ascend-910C', 2.00, NULL, 'gpu_hour', unixepoch(), NULL);

-- =============================================
-- 6. 服务目录 (service_catalog) - 昇腾
-- =============================================
INSERT INTO service_catalog (id, name, description, service_type, gpu_model, unit_price, unit, billing_cycle, status, features) VALUES
('svc_910b_hourly', '昇腾910B 按需', '华为昇腾910B 64GB，国产AI训练，支持MindSpore', 'gpu_hour', 'Ascend-910B', 1.20, 'GPU/小时', 'hourly', 'active', '["64GB HBM2e","300GB/s HCCS","MindSpore框架"]'),
('svc_910c_hourly', '昇腾910C 按需', '华为昇腾910C 128GB，超节点全互联，大模型训练', 'gpu_hour', 'Ascend-910C', 2.00, 'GPU/小时', 'hourly', 'active', '["128GB HBM3","500GB/s HCCS","超节点架构","支持万亿参数"]'),
('svc_910c_dedicated', '昇腾910C 专属超节点', '整台昇腾910C 8卡超节点独占', 'dedicated_gpu', 'Ascend-910C', 140.00, '节点/天', 'daily', 'active', '["8x Ascend-910C","超节点全互联","1TB/s双向带宽"]');
