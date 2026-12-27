// ==UserScript==
// @name         check
// @namespace    AI-HAUcheckin
// @version      4.1
// @description  打卡查询
// @author       皓月千里
// @run-at       document-end
// @match        https://msign.hau.edu.cn/exercise/main
// @match        https://vpn.hau.edu.cn/https/webvpn297a18ca01c4ed1fe6327f880b001b1568ee69213fcdbc848e0d35c82bddc76b/exercise/main
// @updateURL    https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@v4.2/HAUcheckin.js
// @downloadURL  https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@v4.2/HAUcheckin.js
// @grant        none
// ==/UserScript==

// 配置区域
// =================================
const POLL_INTERVAL = 1000;

// 运行时状态
let pollTimer = null;
let inFlight = false;
let closed = false;
let lastData = null;
let lastError = null;
let prevBodyOverflow = null;

const pad2 = n => String(n).padStart(2, '0');

// 把「今天 6:00」这类时间点换算成时间戳（用分钟数表示）
function atToday(minutes) {
    const d = new Date();
    d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    return d.getTime();
}

// 2026-12-25 这种格式，用于和历史页的 .when 比对
function ymd(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}
// ================================
function closeModal() {
    closed = true;
    stopPolling();

    document.removeEventListener('keydown', onModalKeydown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.getElementById('checkin-modal')?.remove();
    document.getElementById('checkin-overlay')?.remove();

    if (prevBodyOverflow !== null) {
        document.body.style.overflow = prevBodyOverflow;
        prevBodyOverflow = null;
    }
}

function onModalKeydown(e) {
    if (e.key === 'Escape') {
        closeModal();
        return;
    }
    if (e.key === 'Enter') {
        const active = document.activeElement;
        const modal = document.getElementById('checkin-modal');
        if (active && (active.id === 'checkin-close' || modal?.contains(active))) {
            closeModal();
        }
    }
}

// 样式
function injectModalStyle() {
    if (document.getElementById('checkin-modal-style')) return;

    const style = document.createElement('style');
    style.id = 'checkin-modal-style';
    style.textContent = `
        @keyframes checkinSlideIn {
            from { opacity: 0; transform: translate(-50%, -60%); }
            to { opacity: 1; transform: translate(-50%, -50%); }
        }

        #checkin-overlay {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.35);
            z-index: 9999;
        }

        #checkin-modal {
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            box-sizing: border-box;
            width: min(460px, calc(100vw - 24px));
            max-height: 86vh;
            max-height: 86dvh;
            overflow-y: auto;
            overscroll-behavior: contain;
            -webkit-overflow-scrolling: touch;
            background: #fff;
            border-radius: 14px;
            padding: 20px;
            box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
            z-index: 10000;
            color: #333;
            pointer-events: auto;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 15px;
            line-height: 1.5;
            animation: checkinSlideIn 0.3s ease-out;
        }

        #checkin-modal h2 { margin: 0; font-size: 19px; }
        #checkin-modal h3 { margin: 0 0 8px; font-size: 16px; }
        #checkin-modal p { margin: 4px 0; word-break: break-word; }

        .checkin-footer {
            margin-top: 18px;
            display: flex;
            gap: 10px;
        }

        #checkin-close {
            flex: 1 1 auto;
            height: 44px;
            border: none;
            border-radius: 10px;
            font-family: inherit;
            font-size: 16px;
            font-weight: 600;
            letter-spacing: 1px;
            line-height: 44px;
            padding: 0;
            cursor: pointer;
            background: linear-gradient(135deg, #1e80ff 0%, #0b6fe6 100%);
            color: #fff;
            box-shadow: 0 4px 12px rgba(11, 111, 230, 0.28);
            transition: transform 0.12s ease, box-shadow 0.2s ease, filter 0.2s ease;
            -webkit-tap-highlight-color: transparent;
            touch-action: manipulation;
            -webkit-appearance: none;
            appearance: none;
        }

        #checkin-close:hover { filter: brightness(1.08); }
        #checkin-close:active { transform: scale(0.98); filter: brightness(0.96); }
        #checkin-close:focus { outline: none; }

        #checkin-updated {
            margin: 4px 0 0;
            color: #9aa0a6;
            font-size: 12px;
            text-align: center;
        }

        @media (max-width: 480px) {
            #checkin-modal {
                width: calc(100vw - 16px);
                max-height: 88vh;
                max-height: 88dvh;
                padding: 14px;
                border-radius: 12px;
                font-size: 14px;
            }
            #checkin-modal h2 { font-size: 17px; }
            #checkin-modal h3 { font-size: 15px; }
            .checkin-footer { margin-top: 14px; }
        }
    `;
    document.head.appendChild(style);
}

// 数据获取
async function getHTML(url) {
    const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    if (res.url && !/\/exercise\//.test(res.url)) {
        throw new Error('登录可能已失效（请求被重定向到 ' + res.url + '）');
    }
    return res.text();
}

async function fetchAllData() {
    const [checkingHtml, historyHtml, kwCheckingHtml, kwHistoryHtml] = await Promise.all([
        getHTML('https://msign.hau.edu.cn/exercise/checking'),
        getHTML('https://msign.hau.edu.cn/exercise/check_history'),
        getHTML('https://msign.hau.edu.cn/exercise/kwchecking'),
        getHTML('https://msign.hau.edu.cn/exercise/kwcheck_history')
    ]);

    const parser = new DOMParser();
    const checkingDoc = parser.parseFromString(checkingHtml, 'text/html');
    const historyDoc = parser.parseFromString(historyHtml, 'text/html');
    const kwCheckingDoc = parser.parseFromString(kwCheckingHtml, 'text/html');
    const kwHistoryDoc = parser.parseFromString(kwHistoryHtml, 'text/html');

    const spans1 = historyDoc.querySelectorAll('section.sum span');
    const spans2 = kwHistoryDoc.querySelectorAll('section.sum span');

    const checkin1 = analyzeMorningCheckin(checkingDoc);
    checkin1.success = spans1[0]?.textContent || '0';
    checkin1.remain = spans1[1]?.textContent || '0';

    const checkin2 = analyzeExtraCheckin(kwCheckingDoc);
    checkin2.success = spans2[0]?.textContent || '0';
    checkin2.remain = spans2[1]?.textContent || '0';

    // 历史统计可能已经算上今天了，先比对历史页里有没有今天的日期再决定加不加
    countToday(checkin1, historyDoc);
    countToday(checkin2, kwHistoryDoc);

    return { checkin1, checkin2 };
}

// 今天成功了、但历史页里还没有今天 → 成功 +1，剩余 -1
function countToday(checkin, historyDoc) {
    if (checkin.status !== '打卡成功') return;

    const success = parseInt(checkin.success, 10);
    const remain = parseInt(checkin.remain, 10);
    if (Number.isNaN(success) || Number.isNaN(remain)) return;

    // 历史页结构：<div class="rec"><p class="when">2026-12-25</p>…，最新在最上面
    const today = ymd(new Date());
    const hasToday = [...historyDoc.querySelectorAll('.rec .when')]
        .some(el => (el.textContent || '').trim() === today);

    if (hasToday) {
        checkin.historyHasToday = true;   // 站点已经算过今天，不再 +1
        return;
    }

    checkin.success = String(success + 1);
    checkin.remain = String(Math.max(0, remain - 1));   // 剩余不会减成负数
    checkin.todayCounted = true;
}

function startPolling() {
    if (pollTimer !== null) return;
    poll();                                  
    pollTimer = setInterval(() => {
        if (document.hidden) return;         
        poll();
    }, POLL_INTERVAL);
}

function stopPolling() {
    if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}

function onVisibilityChange() {
    if (!document.hidden) poll();               // 回到前台立刻补一次
}

async function poll() {
    if (closed || inFlight) return;
    inFlight = true;
    try {
        lastData = await fetchAllData();
        lastError = null;
    } catch (error) {
        lastError = error.message;          
    } finally {
        inFlight = false;
    }
    render();
}

function getAllCheckinStatus() {
    injectModalStyle();
    buildModalShell();                      
    render();
    startPolling();
    document.addEventListener('visibilitychange', onVisibilityChange);
}

// 早打卡：6:00 - 7:45
const MORNING_WINDOW = { start: 6 * 60, end: 7 * 60 + 45, label: '7:45', from: '6:00' };

function analyzeMorningCheckin(doc) {
    const result = {
        type: 'morning', name: '早打卡',
        status: '', time: null, countdown: null, times: null,
        message: '', icon: '', color: ''
    };

    const rawTimes = (doc.querySelector('p.meta')?.textContent || '').match(/\d{2}:\d{2}:\d{2}/g) || [];
    const times = [...new Set(rawTimes)];          // 两次时间相同 = 第一次打卡
    const nowMs = Date.now();
    const startMs = atToday(MORNING_WINDOW.start);
    const endMs = atToday(MORNING_WINDOW.end);
    const inWindow = nowMs >= startMs && nowMs < endMs;
    const deadline = inWindow ? { targetTime: endMs, caption: `${MORNING_WINDOW.label} 截止` } : null;

    // 只有三种状态：未打卡 / 打过一次卡 / 打卡成功
    if (times.length >= 2) {
        Object.assign(result, { status: '打卡成功', times, icon: '✅', color: '#28a745' });
        return result;
    }

    if (times.length === 1) {
        Object.assign(result, {
            status: '打过一次卡', time: times[0], icon: '⏱️', color: '#fd7e14',
            countdown: deadline, message: inWindow ? '还需再打一次卡' : '今天只有一次打卡记录'
        });
        return result;
    }

    Object.assign(result, {
        status: '未打卡', icon: '⚪', color: '#6c757d',
        countdown: deadline,
        message: nowMs < startMs ? `${MORNING_WINDOW.from} 开始打卡` : (inWindow ? '可以前往打卡' : '')
    });
    return result;
}

// 课外打卡：8:00 - 22:00
const EXTRA_WINDOW = { start: 8 * 60, end: 22 * 60, label: '22:00', from: '8:00' };

function analyzeExtraCheckin(doc) {
    const result = {
        type: 'extra', name: '课外打卡',
        status: '', time: null, countdown: null, times: null,
        message: '', icon: '', color: ''
    };

    const rawTimes = (doc.querySelector('p.meta')?.textContent || '').match(/\d{2}:\d{2}:\d{2}/g) || [];
    const times = [...new Set(rawTimes)];          // 两次时间相同 = 第一次打卡
    const nowMs = Date.now();
    const startMs = atToday(EXTRA_WINDOW.start);
    const endMs = atToday(EXTRA_WINDOW.end);
    const inWindow = nowMs >= startMs && nowMs < endMs;
    const deadline = inWindow ? { targetTime: endMs, caption: `${EXTRA_WINDOW.label} 截止` } : null;

    if (times.length > 0) {
        const whenText = (doc.querySelector('.when')?.textContent || '').trim();
        const dateMatch = whenText.match(/\d{4}-\d{2}-\d{2}/);
        result.date = dateMatch ? dateMatch[0] : whenText;
    }

    // 只有三种状态：未打卡 / 打过一次卡 / 打卡成功
    if (times.length >= 2) {
        Object.assign(result, { status: '打卡成功', times, icon: '✅', color: '#28a745' });
        return result;
    }

    if (times.length === 1) {
        Object.assign(result, {
            status: '打过一次卡', time: times[0], icon: '⏱️', color: '#fd7e14',
            countdown: deadline, message: inWindow ? '还需再打一次卡' : '今天只有一次打卡记录'
        });
        return result;
    }

    Object.assign(result, {
        status: '未打卡', icon: '⚪', color: '#6c757d',
        countdown: deadline,
        message: nowMs < startMs ? `${EXTRA_WINDOW.from} 开始打卡` : (inWindow ? '可以前往打卡' : '')
    });
    return result;
}


function buildModalShell() {
    if (document.getElementById('checkin-modal')) return;

    const overlay = document.createElement('div');
    overlay.id = 'checkin-overlay';
    overlay.addEventListener('click', closeModal);

    const modal = document.createElement('div');
    modal.id = 'checkin-modal';
    modal.innerHTML = `
        <div style="text-align: center; margin-bottom: 14px;">
            <h2 style="margin: 0; color: #333;">📋 打卡信息汇总</h2>
            <p id="checkin-updated"></p>
        </div>
        <div id="checkin-body"></div>
        <div class="checkin-footer">
            <button id="checkin-close" type="button">关闭</button>
        </div>
    `;

    modal.querySelector('#checkin-close').addEventListener('click', closeModal, true);

    document.body.append(overlay, modal);
    document.addEventListener('keydown', onModalKeydown);

    if (prevBodyOverflow === null) prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
}

function render() {
    if (closed) return;

    injectModalStyle();
    buildModalShell();

    const body = document.getElementById('checkin-body');
    if (!body) return;

    if (!lastData) {
        body.innerHTML = `
            <p style="text-align:center; color:#666; padding:18px 0;">
                ${lastError ? '❌ 获取数据失败：' + escapeHtml(lastError) : '⏳ 正在获取打卡状态…'}
            </p>
            <p style="text-align:center; color:#9aa0a6; font-size:12px;">
                ${lastError ? '持续重试中…' : ''}
            </p>
        `;
    } else {
        body.innerHTML = `
            <div style="background: #f8f9fa; border-radius: 10px; padding: 15px; margin-bottom: 15px;">
                ${generateCheckinHTML(lastData.checkin1)}
            </div>
            <div style="background: #f8f9fa; border-radius: 10px; padding: 15px; margin-bottom: 20px;">
                ${generateCheckinHTML(lastData.checkin2)}
            </div>
            ${lastError ? `<p style="color:#b02a37; font-size:12px;">⚠️ 最近一次获取失败：${escapeHtml(lastError)}（上面是上一次成功的数据）</p>` : ''}
        `;
    }

    const now = new Date();
    const stamp = document.getElementById('checkin-updated');
    if (stamp) {
        stamp.textContent = `实时刷新 · 更新于 ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
    }
}

function generateCheckinHTML(checkin) {
    let html = `<div><h3 style="color: #333;">【${checkin.name}】</h3>`;

    if (checkin.type === 'extra' && checkin.date) {
        html += `<p style="color: #666;">📅 日期: <strong>${checkin.date}</strong></p>`;
    }

    if (checkin.time && !checkin.times) {
        const timeLabel = checkin.type === 'morning' ? '时间' : '第一次打卡';
        html += `<p style="color: #666;">🕐 ${timeLabel}: <strong>${checkin.time}</strong></p>`;
    }

    if (checkin.times && checkin.times.length >= 2) {
        html += `<p style="color: #666;">🕐 时间: <strong>${checkin.times[0]} - ${checkin.times[1]}</strong></p>`;
    }

    html += `<p style="color: ${checkin.color}; font-weight: bold;">
        ${checkin.icon} 状态: ${checkin.status}
    </p>`;

    if (checkin.countdown) {
        const cd = countdownStyle(checkin.countdown);
        html += `
            <div class="checkin-countdown" style="margin-top: 10px; padding: 12px; background: ${cd.bg}; border-radius: 8px; text-align: center;">
                <span style="font-size: clamp(20px, 7vw, 28px); font-weight: bold; color: ${cd.color};">${cd.text}</span>
                ${cd.caption ? `<span style="display: block; margin-top: 4px; font-size: 12px; color: #8a8f94;">${escapeHtml(cd.caption)}</span>` : ''}
            </div>
        `;
    }

    if (checkin.message && checkin.status !== '打卡成功') {
        html += `<p style="color: #666;">💡 ${checkin.message}</p>`;
    }

    const counted = (checkin.todayCounted || checkin.historyHasToday) ? '（含今日）' : '';
    html += `<p style="color: #666;">📊 成功: <strong>${checkin.success}</strong> 次${counted} | 剩余: <strong>${checkin.remain}</strong> 次</p>`;
    html += `</div>`;

    return html;
}

function countdownStyle(cd) {
    const now = Date.now();

    if (now >= cd.targetTime) {
        return { bg: '#f8d7da', color: '#721c24', text: '❌ 已超时', caption: '' };
    }

    const left = cd.targetTime - now;
    const hh = Math.floor(left / 3600000);
    const mm = Math.floor((left % 3600000) / 60000);
    const ss = Math.floor((left % 60000) / 1000);
    // 超过 1 小时带上小时，避免「14:05」被看成下午两点
    const text = `⏱️ 剩余 ${hh > 0 ? `${hh}:${pad2(mm)}` : pad2(mm)}:${pad2(ss)}`;
    const urgent = left <= 5 * 60000;

    return {
        bg: urgent ? '#ffe0b2' : '#fff3cd',
        color: urgent ? '#e65100' : '#856404',
        text,
        caption: cd.caption || ''
    };
}

getAllCheckinStatus();
