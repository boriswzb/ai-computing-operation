"""
Quant V3 — 券商桥接层 (Python)
================================
在 QMT/miniQMT 所在的 Windows 机器上运行此服务。
V3 引擎通过 HTTP 调用本服务来执行真实交易。

启动方式:
    python broker-bridge.py --port 8800 --qmt-path "D:\\迅投极速交易终端\\userdata_mini"

依赖:
    pip install flask xtquant

架构:
    V3 (Node.js/Linux) --HTTP--> broker-bridge.py (Windows) --xtquant--> QMT --> 券商
"""

import json
import logging
import sys
import os
from datetime import datetime
from flask import Flask, request, jsonify

app = Flask(__name__)
logging.basicConfig(level=logging.INFO, format='[%(asctime)s] %(message)s')
log = logging.getLogger('broker-bridge')

# ==================== 配置 ====================

QMT_PATH = None        # miniQMT userdata_mini 路径
SESSION_ID = 123456    # 会话 ID（多策略时需不同）
ACCOUNT = None         # 资金账号
xt_trader = None       # XtQuantTrader 实例
connected = False

# ==================== QMT 连接 ====================

def init_qmt(path: str, account: str):
    """初始化 QMT 连接"""
    global xt_trader, connected, QMT_PATH, ACCOUNT

    QMT_PATH = path
    ACCOUNT = account

    try:
        from xtquant.xttrader import XtQuantTrader, XtQuantTraderCallback
        from xtquant.xttype import StockAccount

        class BridgeCallback(XtQuantTraderCallback):
            def on_disconnected(self):
                global connected
                connected = False
                log.warning("⚠️ QMT 连接断开")

            def on_stock_order(self, order):
                log.info(f"📋 订单更新: {order.stock_code} 状态={order.order_status} "
                        f"成交量={order.order_volume} 成交价={order.traded_price}")

            def on_stock_trade(self, trade):
                log.info(f"💰 成交: {trade.stock_code} 价格={trade.traded_price} "
                        f"数量={trade.traded_volume} 金额={trade.traded_amount}")

            def on_order_error(self, error):
                log.error(f"❌ 下单失败: order_id={error.order_id} "
                         f"error_id={error.error_id} msg={error.error_msg}")

            def on_cancel_error(self, error):
                log.error(f"❌ 撤单失败: {error.order_id} msg={error.error_msg}")

            def on_account_status(self, status):
                log.info(f"📊 账户状态: {status.account_id} status={status.status}")

        xt_trader = XtQuantTrader(path, SESSION_ID)
        callback = BridgeCallback()
        xt_trader.register_callback(callback)
        xt_trader.start()
        connect_result = xt_trader.connect()

        if connect_result == 0:
            # 订阅账号
            acc = StockAccount(account)
            xt_trader.subscribe(acc)
            connected = True
            log.info(f"✅ QMT 连接成功: path={path} account={account}")
            return True
        else:
            log.error(f"❌ QMT 连接失败: result={connect_result}")
            return False

    except ImportError:
        log.error("❌ xtquant 未安装。请先: pip install xtquant")
        return False
    except Exception as e:
        log.error(f"❌ QMT 初始化异常: {e}")
        return False


# ==================== API 端点 ====================

@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        'status': 'ok' if connected else 'disconnected',
        'qmt_path': QMT_PATH,
        'account': ACCOUNT,
        'time': datetime.now().isoformat(),
    })


@app.route('/account', methods=['GET'])
def get_account():
    """查询账户资产"""
    if not connected:
        return jsonify({'success': False, 'error': 'QMT 未连接'}), 503

    try:
        from xtquant.xttype import StockAccount
        acc = StockAccount(ACCOUNT)
        asset = xt_trader.query_stock_asset(acc)
        if asset:
            return jsonify({
                'success': True,
                'data': {
                    'cash': asset.cash,                      # 可用资金
                    'frozen_cash': asset.frozen_cash,        # 冻结资金
                    'market_value': asset.market_value,      # 持仓市值
                    'total_asset': asset.total_asset,        # 总资产
                }
            })
        return jsonify({'success': False, 'error': '查询资产失败'}), 500
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@app.route('/positions', methods=['GET'])
def get_positions():
    """查询持仓"""
    if not connected:
        return jsonify({'success': False, 'error': 'QMT 未连接'}), 503

    try:
        from xtquant.xttype import StockAccount
        acc = StockAccount(ACCOUNT)
        positions = xt_trader.query_stock_positions(acc)

        result = []
        for p in (positions or []):
            result.append({
                'code': p.stock_code,                  # 如 '600519.SH'
                'volume': p.volume,                    # 持仓数量
                'can_use_volume': p.can_use_volume,   # 可用数量
                'avg_price': p.avg_price,              # 成本价
                'market_value': p.market_value,        # 市值
                'profit': getattr(p, 'profit', 0),     # 浮动盈亏
            })
        return jsonify({'success': True, 'data': result})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@app.route('/orders', methods=['GET'])
def get_orders():
    """查询当日委托"""
    if not connected:
        return jsonify({'success': False, 'error': 'QMT 未连接'}), 503

    try:
        from xtquant.xttype import StockAccount
        acc = StockAccount(ACCOUNT)
        orders = xt_trader.query_stock_orders(acc)

        result = []
        for o in (orders or []):
            result.append({
                'order_id': o.order_id,
                'code': o.stock_code,
                'price': o.price,
                'volume': o.order_volume,
                'traded_volume': o.traded_volume,
                'status': o.order_status,
                'type': 'buy' if o.order_type == 23 else 'sell',
            })
        return jsonify({'success': True, 'data': result})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@app.route('/buy', methods=['POST'])
def buy():
    """限价买入"""
    if not connected:
        return jsonify({'success': False, 'error': 'QMT 未连接'}), 503

    try:
        body = request.get_json()
        code = body['code']        # 如 '600519.SH'
        price = body['price']      # 限价
        volume = body['volume']    # 股数

        from xtquant.xttype import StockAccount
        from xtquant import xtconstant

        acc = StockAccount(ACCOUNT)
        order_id = xt_trader.order_stock(
            acc, code, xtconstant.STOCK_BUY,
            volume, xtconstant.FIX_PRICE, price,
            'V3-Auto', 'V3引擎信号'
        )

        log.info(f"📈 买入: {code} {volume}股 @{price} → order_id={order_id}")
        return jsonify({
            'success': order_id > 0,
            'data': {'order_id': order_id, 'code': code, 'volume': volume, 'price': price},
        })
    except Exception as e:
        log.error(f"❌ 买入失败: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500


@app.route('/sell', methods=['POST'])
def sell():
    """限价卖出"""
    if not connected:
        return jsonify({'success': False, 'error': 'QMT 未连接'}), 503

    try:
        body = request.get_json()
        code = body['code']
        price = body['price']
        volume = body['volume']

        from xtquant.xttype import StockAccount
        from xtquant import xtconstant

        acc = StockAccount(ACCOUNT)
        order_id = xt_trader.order_stock(
            acc, code, xtconstant.STOCK_SELL,
            volume, xtconstant.FIX_PRICE, price,
            'V3-Auto', 'V3引擎信号'
        )

        log.info(f"📉 卖出: {code} {volume}股 @{price} → order_id={order_id}")
        return jsonify({
            'success': order_id > 0,
            'data': {'order_id': order_id, 'code': code, 'volume': volume, 'price': price},
        })
    except Exception as e:
        log.error(f"❌ 卖出失败: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500


@app.route('/cancel', methods=['POST'])
def cancel():
    """撤单"""
    if not connected:
        return jsonify({'success': False, 'error': 'QMT 未连接'}), 503

    try:
        body = request.get_json()
        order_id = body['order_id']

        from xtquant.xttype import StockAccount
        acc = StockAccount(ACCOUNT)
        result = xt_trader.cancel_order_stock(acc, order_id)

        log.info(f"🚫 撤单: order_id={order_id} result={result}")
        return jsonify({'success': True, 'data': {'cancelled': result}})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


# ==================== 启动 ====================

if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description='Quant V3 券商桥接层')
    parser.add_argument('--port', type=int, default=8800, help='HTTP 端口 (默认 8800)')
    parser.add_argument('--qmt-path', type=str, required=True, help='miniQMT userdata_mini 完整路径')
    parser.add_argument('--account', type=str, required=True, help='资金账号')
    parser.add_argument('--host', type=str, default='0.0.0.0', help='监听地址')

    args = parser.parse_args()

    log.info(f"🚀 启动券商桥接层: port={args.port}")
    log.info(f"   QMT路径: {args.qmt_path}")
    log.info(f"   资金账号: {args.account}")

    success = init_qmt(args.qmt_path, args.account)
    if not success:
        log.warning("⚠️ QMT 初始化失败，将以\"未连接\"模式运行（可手动重连）")

    app.run(host=args.host, port=args.port, debug=False)