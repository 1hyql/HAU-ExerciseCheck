// ==UserScript==
// @name         check
// @namespace    AI-HAUcheckin
// @version      3.7
// @description  打卡查询
// @author       皓月千里
// @run-at       document-end
// @match        https://msign.hau.edu.cn/exercise/main
// @match        https://vpn.hau.edu.cn/https/webvpn297a18ca01c4ed1fe6327f880b001b1568ee69213fcdbc848e0d35c82bddc76b/exercise/main
// @updateURL    https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@v4.1/HAUcheckin.js
// @downloadURL  https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@v4.1/HAUcheckin.js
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

    return { checkin1, checkin2 };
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

function analyzeMorningCheckin(doc) {
    const result = {
        type: 'morning', name: '早打卡',
        status: '', time: null, countdown: null, tag: '',
        message: '', icon: '', color: ''
    };

    const times = (doc.querySelector('p.meta')?.textContent || '').match(/\d{2}:\d{2}:\d{2}/g) || [];
    const distinct = [...new Set(times)];
    const now = new Date();

    const tagEl = doc.querySelector('.tag.ok, .tag.bad, .tag.quiet');
    const tagClass = tagEl?.className || '';
    const tagText = (tagEl?.textContent || '').trim();
    const isBad = tagClass.includes('bad');
    const isOk = tagClass.includes('ok');
    if ((isOk || isBad) && tagText) result.tag = tagText;

    if (distinct.length === 0) {
        const emptyText = (doc.querySelector('p.empty')?.textContent || '').trim();
        result.currentTime = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
        const beforeStart = now.getHours() < 7 || (now.getHours() === 7 && now.getMinutes() < 40);
        Object.assign(result, beforeStart
            ? {
                status: '未打卡', icon: '⚪', color: '#6c757d',
                message: emptyText ? `${emptyText}，可以前往打卡` : '可以前往打卡'
            }
            : {
                status: '今天未打卡', icon: '❌', color: '#dc3545',
                message: emptyText || '今天没有打卡记录'
            });
        return result;
    }

    if (!isBad && distinct.length >= 2) {
        Object.assign(result, { status: '今日打卡成功', times: distinct, icon: '✅', color: '#28a745' });
        return result;
    }

    result.time = distinct[0];
    const nowMs = Date.now();
    const hard = new Date();
    hard.setHours(7, 45, 0, 0);             
    const hardTarget = hard.getTime();

    const invalidNote = isBad
        ? `⚠️ 站点判定「${escapeHtml(tagText || '无效')}」，这次打卡不算，需要重新打卡`
        : '';

    if (nowMs >= hardTarget) {
        Object.assign(result, {
            status: '今日打卡失败',
            message: isBad ? '打卡被判定无效，且已过 7:45' : '7:45 前未完成二次打卡',
            icon: '❌', color: '#dc3545'
        });
        return result;
    }

    Object.assign(result, {
        status: isBad ? '打卡无效·待二次打卡' : '待二次打卡',
        icon: isBad ? '⚠️' : '⏱️', color: '#fd7e14',
        countdown: { targetTime: hardTarget },
        message: [invalidNote, '早打卡规定 7:45 前完成'].filter(Boolean).join('<br>')
    });
    return result;
}

function analyzeExtraCheckin(doc) {
    const result = {
        type: 'extra', name: '课外打卡',
        status: '', time: null, countdown: null, tag: '',
        message: '', icon: '', color: ''
    };

    const tagEl = doc.querySelector('.tag.ok, .tag.bad, .tag.quiet');
    const statusClass = tagEl?.className || '';
    const tagText = (tagEl?.textContent || '').trim();
    const isBad = statusClass.includes('bad');
    const isOk = statusClass.includes('ok');

    if ((isOk || isBad) && tagText) result.tag = tagText;

    const times = (doc.querySelector('p.meta')?.textContent || '').match(/\d{2}:\d{2}:\d{2}/g) || [];

    const distinct = [...new Set(times)];

    if (distinct.length === 0) {
        const emptyText = (doc.querySelector('p.empty')?.textContent || '').trim();
        Object.assign(result, {
            status: '未打卡', icon: '⚪', color: '#6c757d',
            message: emptyText
        });
        return result;
    }

    const whenText = doc.querySelector('.when')?.textContent.trim() || '';
    const dateMatch = whenText.match(/\d{4}-\d{2}-\d{2}/);
    result.date = dateMatch ? dateMatch[0] : (whenText || '无数据');

    if (!isBad && distinct.length >= 2) {
        Object.assign(result, { status: '打卡成功', times: distinct, icon: '✅', color: '#28a745' });
        return result;
    }

    result.time = distinct[0];
    const start = new Date();
    const [h, m, s] = distinct[0].split(':').map(Number);
    start.setHours(h, m, s, 0);

    const nowMs = Date.now();
    const softTarget = start.getTime() + 30 * 60000;
    const hardTarget = start.getTime() + 50 * 60000;
    const invalidNote = isBad
        ? `⚠️ 站点判定「${escapeHtml(tagText || '无效')}」，这次打卡不算`
        : '';

    if (nowMs >= hardTarget) {
        Object.assign(result, {
            status: '今日打卡失败', message: isBad ? '打卡被判定无效，且已超时' : '明天再来吧',
            icon: '❌', color: '#dc3545'
        });
        return result;
    }

    if (nowMs < softTarget) {
        Object.assign(result, {
            status: isBad ? '无效·待二次打卡' : '待二次打卡', icon: '⏱️', color: '#ffc107',
            countdown: { softTarget, targetTime: hardTarget },
            message: [invalidNote, '倒计时结束后前往二次打卡'].filter(Boolean).join('<br>')
        });
    } else {
        Object.assign(result, {
            status: isBad ? '无效·即将超时' : '即将超时', icon: '⚠️', color: '#fd7e14',
            countdown: { softTarget: null, targetTime: hardTarget },
            message: [invalidNote, '请在倒计时结束前完成二次打卡'].filter(Boolean).join('<br>')
        });
    }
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

    if (checkin.type === 'morning' && checkin.currentTime) {
        html += `<p style="color: #666;">🕐 当前时间: ${checkin.currentTime}</p>`;
    }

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

    if (checkin.tag) {
        html += `<p style="color: #666;">🏷️ 站点判定: <strong>${escapeHtml(checkin.tag)}</strong></p>`;
    }

    html += `<p style="color: ${checkin.color}; font-weight: bold;">
        ${checkin.icon} 状态: ${checkin.status}
    </p>`;

    if (checkin.countdown) {
        const cd = countdownStyle(checkin.countdown);
        html += `
            <div class="checkin-countdown" style="margin-top: 10px; padding: 12px; background: ${cd.bg}; border-radius: 8px; text-align: center;">
                <span style="font-size: clamp(20px, 7vw, 28px); font-weight: bold; color: ${cd.color};">${cd.text}</span>
            </div>
        `;
    }

    if (checkin.message && checkin.status !== '打卡成功' && checkin.status !== '今日打卡成功') {
        html += `<p style="color: #666;">💡 ${checkin.message}</p>`;
    }

    html += `<p style="color: #666;">📊 成功: <strong>${checkin.success}</strong> 次 | 剩余: <strong>${checkin.remain}</strong> 次</p>`;
    html += `</div>`;

    return html;
}

function countdownStyle(cd) {
    const now = Date.now();

    if (now >= cd.targetTime) {
        return { bg: '#f8d7da', color: '#721c24', text: '❌ 已超时' };
    }

    const inWait = cd.softTarget != null && now < cd.softTarget;
    const target = inWait ? cd.softTarget : cd.targetTime;
    const left = target - now;
    const mm = Math.floor(left / 60000);
    const ss = Math.floor((left % 60000) / 1000);
    const text = `⏱️ ${pad2(mm)}:${pad2(ss)}`;

    if (inWait) {
        return { bg: '#fff3cd', color: '#856404', text };
    }

    const urgent = left <= 2 * 60000;
    return {
        bg: urgent ? '#ffe0b2' : '#fff3cd',
        color: urgent ? '#e65100' : '#856404',
        text
    };
}

getAllCheckinStatus();
