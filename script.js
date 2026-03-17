// チャート状態
let chartState = {
    prices: [],
    timestamps: [],
    exchangePrices: {
        hyperliquid: [],
        aster: [],
        variational: [],
        binance: []
    },
    highPrice: 0,
    lowPrice: 0,
    avgPrice: 0,
    openPrice: 0,
    lastPrice: 0,
    chart: null,
    timeframe: '1h',
    updateInterval: 500,
    maxDataPoints: 120 // 60秒分（60秒 / 0.5秒）
};

// 複数エクスチェンジの価格
let exchangePrices = {
    hyperliquid: null,
    aster: null,
    variational: null,
    binance: null
};

// チャートの初期化
function initChart() {
    startBinanceWebSocket && startBinanceWebSocket();
    startAsterWebSocket && startAsterWebSocket();
    const ctx = document.getElementById('priceChart').getContext('2d');

    // 各取引所の色定義
    const colors = {
        hyperliquid: '#00d4ff',
        aster: '#00ff88',
        variational: '#ffaa00',
        binance: '#aa00ff'
    };

    const datasets = [];
    const exchanges = ['hyperliquid', 'aster', 'variational', 'binance'];
    
    exchanges.forEach(exchange => {
        datasets.push({
            label: exchange.charAt(0).toUpperCase() + exchange.slice(1),
            data: chartState.exchangePrices[exchange],
            borderColor: colors[exchange],
            backgroundColor: 'transparent',
            borderWidth: 2,
            fill: false,
            pointRadius: 0,
            pointHoverRadius: 0,
            tension: 0.3
        });
    });
    
    chartState.chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: chartState.timestamps,
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: {
                duration: 0
            },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: '#e0e0e0',
                        font: { size: 8 },
                        padding: 5,
                        boxWidth: 8
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: false,
                    min: 60000,
                    max: 60600,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)',
                        drawBorder: true
                    },
                    ticks: {
                        color: '#888',
                        font: { size: 8 },
                        stepSize: 50,
                        callback: function(value) {
                            return '$' + value.toLocaleString();
                        }
                    }
                },
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#888',
                        maxTicksLimit: 8,
                        font: { size: 7 }
                    }
                }
            }
        }
    });
}

// Binance BTC Futures価格取得
async function fetchBinancePrice() {
    try {
        const response = await fetch('https://fapi.binance.com/fapi/v1/ticker/price?symbol=BTCUSDT');
        if (!response.ok) throw new Error('Binance API error');
        const data = await response.json();
        return parseFloat(data.price);
    } catch (error) {
        console.error('Binance fetch error:', error);
        return null;
    }
}


// Hyperliquid価格取得
async function fetchHyperliquidPrice() {
    try {
        const response = await fetch('https://api.hyperliquid.xyz/info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'allMids' })
        });
        if (!response.ok) throw new Error('Hyperliquid API error');
        const data = await response.json();
        if (data && data['BTC']) {
            return parseFloat(data['BTC']);
        }
        return null;
    } catch (error) {
        console.error('Hyperliquid fetch error:', error);
        return null;
    }
}

// Variational REST APIで価格取得（quotes mid価格を使用）
async function fetchVariationalPrice() {
    try {
        const res = await fetch('https://omni-client-api.prod.ap-northeast-1.variational.io/metadata/stats');
        if (!res.ok) throw new Error('Variational API error');
        const data = await res.json();
        const btc = (data.listings || []).find(l => l.ticker === 'BTC');
        if (!btc) return null;
        // quotes.size_1k のbid/ask中間値を優先（リアルタイム性が高い）
        const q = btc.quotes;
        const tier = (q && q.size_100k) || (q && q.size_1k);
        if (tier && tier.bid && tier.ask) {
            return (parseFloat(tier.bid) + parseFloat(tier.ask)) / 2;
        }
        // フォールバック: mark_price
        if (btc.mark_price != null) return parseFloat(btc.mark_price);
        return null;
    } catch (e) {
        console.error('[Variational REST] error:', e.message);
        return null;
    }
}


// Binance WebSocketでリアルタイム価格取得
let binanceWS = null;
function startBinanceWebSocket() {
    if (binanceWS) {
        binanceWS.close();
    }
    binanceWS = new WebSocket('wss://fstream.binance.com/ws/btcusdt@markPrice');
    binanceWS.onmessage = function(event) {
        try {
            const data = JSON.parse(event.data);
            if (data.p) {
                exchangePrices.binance = parseFloat(data.p);
            }
        } catch (e) {
            console.error('Binance WS error:', e);
        }
    };
    binanceWS.onerror = function(e) {
        console.error('Binance WS connection error:', e);
    };
    binanceWS.onclose = function() {
        setTimeout(startBinanceWebSocket, 5000);
    };
}

// ASTER WebSocketでリアルタイム価格取得
let asterWS = null;
function startAsterWebSocket() {
    if (asterWS) {
        asterWS.close();
    }
    asterWS = new WebSocket('wss://fstream.asterdex.com/ws/btcusdt@markPrice');
    asterWS.onmessage = function(event) {
        try {
            const data = JSON.parse(event.data);
            if (data.p) {
                exchangePrices.aster = parseFloat(data.p);
            }
        } catch (e) {
            console.error('ASTER WS error:', e);
        }
    };
    asterWS.onerror = function(e) {
        console.error('ASTER WS connection error:', e);
    };
    asterWS.onclose = function() {
        // 再接続（5秒後）
        setTimeout(startAsterWebSocket, 5000);
    };
}



// すべての取引所から価格を取得
// Hyperliquid: 500msごと / Variational: 2秒ごと（APIリミット考慮）
let variationalPollCounter = 0;
async function fetchAllExchangePrices() {
    // HyperliquidはREST APIで高頻度取得（500ms）
    const hlResult = await fetchHyperliquidPrice();
    exchangePrices.hyperliquid = hlResult;

    // VariationalはREST APIで1秒ごと（2回に1回）
    if (variationalPollCounter % 2 === 0) {
        const varResult = await fetchVariationalPrice();
        if (varResult) exchangePrices.variational = varResult;
    }
    variationalPollCounter++;

    // aster, binance はWebSocketで常時更新
    return exchangePrices;
}

// ティッカーを更新（TradingView スタイル）
function updateTicker() {
    const container = document.getElementById('tickerContainer');
    if (!container) return;
    
    container.innerHTML = '';
    
    const exchanges = [
        { name: 'Hyperliquid', price: exchangePrices.hyperliquid, symbol: 'HL' },
        { name: 'ASTER', price: exchangePrices.aster, symbol: 'AST' },
        { name: 'Variational', price: exchangePrices.variational, symbol: 'VAR' },
        { name: 'Binance', price: exchangePrices.binance, symbol: 'BIN' }
    ];
    
    exchanges.forEach(exchange => {
        const item = document.createElement('div');
        item.className = 'ticker-item';
        
        if (exchange.price !== null && exchange.price !== undefined && !isNaN(exchange.price)) {
            const formattedPrice = exchange.price.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
            item.innerHTML = `
                <div class="ticker-badge">${exchange.symbol}</div>
                <span class="exchange-name">${exchange.name}</span>
                <span class="exchange-price">$${formattedPrice}</span>
            `;
            item.style.borderColor = 'rgba(0, 212, 255, 0.5)';
            item.style.backgroundColor = 'rgba(0, 212, 255, 0.1)';
        } else {
            item.innerHTML = `
                <div class="ticker-badge">--</div>
                <span class="exchange-name">${exchange.name}</span>
                <span class="exchange-price loading">Loading...</span>
            `;
            item.style.borderColor = 'rgba(255, 255, 255, 0.2)';
            item.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
        }
        container.appendChild(item);
    });
}

// PERPDEXから価格データを取得
async function fetchPriceData() {
    try {
        // すべての取引所から価格取得
        await fetchAllExchangePrices();
        
        // ティッカー更新
        updateTicker();
        
        // 有効な価格を取得（複数の価格の平均）
        const validPrices = [
            exchangePrices.hyperliquid,
            exchangePrices.aster,
            exchangePrices.variational,
            exchangePrices.binance
        ].filter(p => p !== null && p !== undefined);
        
        if (validPrices.length === 0) {
            return null;
        }
        
        const avgPrice = validPrices.reduce((a, b) => a + b, 0) / validPrices.length;
        
        return { price: avgPrice };
    } catch (error) {
        console.error('Error fetching price:', error);
        return null;
    }
}

// チャートにデータを追加
async function updateChart() {
    const data = await fetchPriceData();
    
    if (!data) {
        updateStatus(false);
        return;
    }
        
    const now = new Date();
    const timeString = now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    // 初回またはオープン価格の設定
    if (chartState.openPrice === 0) {
        chartState.openPrice = data.price;
    }
    
    chartState.lastPrice = data.price;
    chartState.avgPrice = data.price;
    
    // タイムスタンプを追加
    chartState.timestamps.push(timeString);
    if (chartState.timestamps.length > chartState.maxDataPoints) {
        chartState.timestamps.shift();
    }
    
    // 各取引所の価格をチャートに追加
    const exchanges = ['hyperliquid', 'aster', 'variational', 'binance'];
    exchanges.forEach((exchange, idx) => {
        if (exchangePrices[exchange] !== null && exchangePrices[exchange] !== undefined) {
            chartState.exchangePrices[exchange].push(exchangePrices[exchange]);
        } else {
            chartState.exchangePrices[exchange].push(null);
        }
        
        // データ長さ制限
        if (chartState.exchangePrices[exchange].length > chartState.maxDataPoints) {
            chartState.exchangePrices[exchange].shift();
        }
    });
    
    // UI更新
    updateUI(data);
    
    // チャートを更新
    if (chartState.chart) {
        chartState.chart.data.labels = chartState.timestamps;
        
        // 各取引所のデータをセット
        exchanges.forEach((exchange, idx) => {
            chartState.chart.data.datasets[idx].data = chartState.exchangePrices[exchange];
        });
        
        // Y軸のスケールを平均価格の上下300ドル範囲に設定
        const min = Math.max(0, Math.floor((chartState.avgPrice - 100) / 50) * 50);
        const max = Math.ceil((chartState.avgPrice + 100) / 50) * 50;
        chartState.chart.options.scales.y.min = min;
        chartState.chart.options.scales.y.max = max;
        
        chartState.chart.update('none');
    }
    
    updateStatus(true);
}

// UI更新
function updateUI(data) {
    // 現在の価格
    document.getElementById('currentPrice').textContent = '$' + data.price.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
    
    // 24時間高値・安値
    const validPricesForHL = Object.entries(exchangePrices)
        .filter(([k, p]) => k !== '_change24h' && p !== null && p !== undefined && !isNaN(p))
        .map(([, p]) => p);
    if (validPricesForHL.length > 0) {
        document.getElementById('high24h').textContent = '$' + Math.max(...validPricesForHL).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
        document.getElementById('low24h').textContent = '$' + Math.min(...validPricesForHL).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }
    
    // 最後の更新時刻
    const now = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    document.getElementById('lastUpdate').textContent = now;
    
    // 乖離幅を更新
    updateSpread();

    // オーダーブックのシミュレーション
    updateOrderBook(data.price);
    
    // 取引履歴のシミュレーション
    updateTradeHistory(data.price);
}

// 乖離幅の計算・表示
function updateSpread() {
    renderSpreadCard(
        'hl',
        exchangePrices.binance,
        exchangePrices.hyperliquid,
        { warn: 5, alert: 15, arb: 20 }
    );
    renderSpreadCard(
        'ast',
        exchangePrices.binance,
        exchangePrices.aster,
        { warn: 5, alert: 15, arb: 20 }
    );
}

function renderSpreadCard(id, base, target, thresholds) {
    const valEl  = document.getElementById(`spread-${id}-val`);
    const pctEl  = document.getElementById(`spread-${id}-pct`);
    const sigEl  = document.getElementById(`spread-${id}-sig`);

    if (base == null || target == null) {
        valEl.textContent = '--';
        pctEl.textContent = '--';
        sigEl.textContent = '待機中';
        sigEl.className = 'spread-signal normal';
        return;
    }

    const diff = target - base;           // + なら target が高い
    const pct  = (diff / base) * 100;

    valEl.textContent = (diff >= 0 ? '+' : '') + diff.toFixed(2) + ' $';
    pctEl.textContent = (pct >= 0 ? '+' : '') + pct.toFixed(4) + '%';

    // 色
    valEl.style.color = diff > 0 ? '#00ff88' : diff < 0 ? '#ff4444' : '#888';

    // シグナル判定（絶対値で判定）
    const abs = Math.abs(diff);
    let label, cls;
    if (abs >= thresholds.arb) {
        label = '🚨 裁定チャンス';
        cls = 'arb';
    } else if (abs >= thresholds.alert) {
        label = '⚠️ 大きな乖離';
        cls = 'alert';
    } else if (abs >= thresholds.warn) {
        label = '📡 乖離拡大';
        cls = 'warning';
    } else {
        label = '✅ 正常';
        cls = 'normal';
    }
    sigEl.textContent = label;
    sigEl.className = `spread-signal ${cls}`;
}

// オーダーブックの更新（シミュレーション）
function updateOrderBook(price) {
    const askContainer = document.getElementById('askOrders');
    const bidContainer = document.getElementById('bidOrders');
    
    askContainer.innerHTML = '';
    bidContainer.innerHTML = '';
    
    // Askオーダー（売り）降順
    for (let i = 5; i >= 1; i--) {
        const askPrice = price + (i * 100);
        const amount = Math.random() * 5 + 0.5;
        const item = document.createElement('div');
        item.className = 'order-item ask';
        item.innerHTML = `
            <div class="price">$${askPrice.toFixed(2)}</div>
            <div class="amount">${amount.toFixed(2)} BTC</div>
        `;
        askContainer.appendChild(item);
    }
    
    // Bidオーダー（買い）
    for (let i = 1; i <= 5; i++) {
        const bidPrice = price - (i * 100);
        const amount = Math.random() * 5 + 0.5;
        const item = document.createElement('div');
        item.className = 'order-item';
        item.innerHTML = `
            <div class="price">$${bidPrice.toFixed(2)}</div>
            <div class="amount">${amount.toFixed(2)} BTC</div>
        `;
        bidContainer.appendChild(item);
    }
}

// 取引履歴の更新（シミュレーション）
function updateTradeHistory(price) {
    const container = document.getElementById('tradesList');
    
    // 直前の取引履歴を保持
    if (!window.tradeHistoryList) {
        window.tradeHistoryList = [];
    }
    
    // 新しい取引を追加
    const tradePrice = price + (Math.random() - 0.5) * 500;
    const amount = Math.random() * 2 + 0.1;
    const isBuy = Math.random() > 0.5;
    const now = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    window.tradeHistoryList.unshift({
        price: tradePrice,
        amount: amount,
        isBuy: isBuy,
        time: now
    });
    
    // 最新50件のみ保持
    if (window.tradeHistoryList.length > 50) {
        window.tradeHistoryList.pop();
    }
    
    // UIに反映
    container.innerHTML = '';
    window.tradeHistoryList.slice(0, 10).forEach(trade => {
        const item = document.createElement('div');
        item.className = 'trade-item ' + (trade.isBuy ? 'buy' : 'sell');
        item.innerHTML = `
            <div class="price">$${trade.price.toFixed(2)}</div>
            <div class="amount">${trade.amount.toFixed(3)} BTC</div>
            <div>${trade.isBuy ? '買い' : '売り'}</div>
            <div class="time">${trade.time}</div>
        `;
        container.appendChild(item);
    });
}

// ステータス更新
function updateStatus(isConnected) {
    const status = document.getElementById('status');
    if (isConnected) {
        status.textContent = '●';
        status.style.color = '#00ff88';
    } else {
        status.textContent = '×';
        status.style.color = '#ff4444';
    }
}

// タイムフレーム変更（表示範囲を変更、更新間隔は常に2秒）
function setTimeframe(timeframe, e) {
    chartState.timeframe = timeframe;
    document.querySelectorAll('.btn-timeframe').forEach(btn => {
        btn.classList.remove('active');
    });
    if (e && e.target) e.target.classList.add('active');
    
    // タイムフレームに基づいて表示するデータポイント数を変更
    if (timeframe === '1m') {
        chartState.maxDataPoints = 30; // 1分 = 60秒 / 2秒 = 30ポイント
    } else if (timeframe === '5m') {
        chartState.maxDataPoints = 150; // 5分 = 300秒 / 2秒 = 150ポイント
    } else if (timeframe === '30m') {
        chartState.maxDataPoints = 900; // 30分 = 1800秒 / 2秒 = 900ポイント
    } else if (timeframe === '1h') {
        chartState.maxDataPoints = 1800; // 1時間 = 3600秒 / 2秒 = 1800ポイント
    }
    
    // 表示間隔を2秒で表示
    document.getElementById('updateInterval').textContent = '2';
    
    // チャートのY軸スケールを更新（平均価格の上下300ドル）
    if (chartState.chart) {
        const min = Math.max(0, Math.floor((chartState.avgPrice - 100) / 50) * 50);
        const max = Math.ceil((chartState.avgPrice + 100) / 50) * 50;
        chartState.chart.options.scales.y.min = min;
        chartState.chart.options.scales.y.max = max;
        chartState.chart.update('none');
    }
}

// チャートリセット
function resetChart() {
    chartState.prices = [];
    chartState.timestamps = [];
    chartState.exchangePrices = {
        hyperliquid: [],
        aster: [],
        variational: [],
        binance: []
    };
    chartState.openPrice = 0;
    
    if (chartState.chart) {
        chartState.chart.data.labels = [];
        chartState.chart.data.datasets.forEach(dataset => {
            dataset.data = [];
        });
        chartState.chart.update();
    }
}

// 初期化
document.addEventListener('DOMContentLoaded', () => {
    initChart();
    
    // リアルタイム更新開始（2秒ごと）
    updateChart();
    window.chartUpdateInterval = setInterval(updateChart, 500);
});

// タブを離れたときは更新を停止
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        console.log('チャート更新を一時停止');
    } else {
        console.log('チャート更新を再開');
        updateChart();
    }
});