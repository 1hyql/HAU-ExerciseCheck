// ==UserScript==
// @name         check
// @namespace    hyql-HAUcheckin
// @version      3.5
// @description  打卡查询-脚本采用模块化设计,方便自行改动. 改动后请关闭脚本自动更新或删除顶部参数区@updataURL行,避免覆盖修改. 脚本保留部分开发调试代码(注释),改动脚本时可调用(绝对不是我懒得删了🤫)
// @author       皓月千里
// @run-at       document-end
// @match        https://msign.hau.edu.cn/exercise/main
// @match        https://vpn.hau.edu.cn/*
// @updateURL    https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@v3.6/check.js
// @downloadURL  https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@v3.6/check.js
// @grant        none
// ==/UserScript==

(async () => {
    if (!location.pathname.endsWith('/exercise/main')) return;
    try {

        // 参数配置区
        //1.URL参数（相对路径，直连/VPN 通用）
        const morningurl = 'checking';
        const morningHistoryurl = 'check_history';
        const extraurl = 'kwchecking';
        const extraHistoryurl = 'kwcheck_history';
        //2.倒计时参数
        let morning;   // 早打卡时间戳
        let kw;        // 课外打卡时间戳
        const five = 5 * 60 * 1000;
        const thirty = 30 * 60 * 1000;
        const fifty = 50 * 60 * 1000;

        // 数据获取模块
        async function getHTML(path) {
            const url = new URL(path, location.href).href;
            const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
            if (!response.ok) throw new Error(`${url} → HTTP ${response.status}`);
            if (response.url && !/\/exercise\//.test(response.url)) {
                throw new Error(`登录可能已失效（被重定向到 ${response.url}）`);
            }
            return response.text();
        }

        function parseFirstTime(text) {
            const times = (text || '').match(/\d{1,2}:\d{2}:\d{2}/g);
            if (!times || !times.length) return undefined;
            const [h, m, s] = times[0].split(':').map(Number);
            const d = new Date();
            d.setHours(h, m, s, 0);
            return d.getTime();
        }

        // 数据处理模块
        //1.当天早打卡状态/时间
        const morningHtml = await getHTML(morningurl);
        const morningDoc = new DOMParser().parseFromString(morningHtml, 'text/html');
        const morningMeta = morningDoc.querySelector('p.meta');
        const morningStatus = morningMeta ? true : false;
        if (morningStatus === true) {
            morning = parseFirstTime(morningMeta.textContent);
        }

        //2.早打卡统计
        const morningHistoryHtml = await getHTML(morningHistoryurl);
        const morningDoc2 = new DOMParser().parseFromString(morningHistoryHtml, 'text/html');
        const morningSpans = morningDoc2.querySelectorAll('section.sum span');

        //3.当天课外打卡状态/时间
        const extraHtml = await getHTML(extraurl);
        const extraDoc = new DOMParser().parseFromString(extraHtml, 'text/html');
        const extraMeta = extraDoc.querySelector('p.meta');
        const extraStatus = extraMeta ? true : false;
        if (extraStatus === true) {
            kw = parseFirstTime(extraMeta.textContent);
        }

        //4.课外打卡统计
        const extraHistoryHtml = await getHTML(extraHistoryurl);
        const extraDoc2 = new DOMParser().parseFromString(extraHistoryHtml, 'text/html');
        const extraSpans = extraDoc2.querySelectorAll('section.sum span');

        // 倒计时模块
        function countdown(startTime, duration, remind) {
            if (typeof startTime !== 'number' || isNaN(startTime)) return '';
            const targetTime = startTime + duration;
            const remaining = targetTime - Date.now();
            if (remaining <= 0) return remind;
            const minutes = Math.floor(remaining / 60000);
            const seconds = String(Math.floor((remaining % 60000) / 1000)).padStart(2, '0');
            return `${minutes}:${seconds}`;
        }

        function morningCountdown() {
            return countdown(morning, five, '倒计时结束后二次打卡');
        }
        function kwStartCountdown() {
            return countdown(kw, thirty, '即将二次打卡');
        }
        function kwEndCountdown() {
            return countdown(kw, fifty, '请前往B点打卡');
        }
        function getExtraCountdown() {
            return Date.now() < kw + thirty ? kwStartCountdown() : kwEndCountdown();
        }

        // 输出参数
        let morningStatus_forHuman;
        let extraStatus_forHuman;
        if (morningStatus === true) {
            morningStatus_forHuman = '已打卡';
        } else {
            morningStatus_forHuman = '未打卡';
        }
        if (extraStatus === true) {
            extraStatus_forHuman = '已打卡';
        } else {
            extraStatus_forHuman = '未打卡';
        }

        const morningCountdownTime = morningCountdown();
        const kwCountdownTime = extraStatus ? getExtraCountdown() : '';

        const countdownOne = morningStatus
            ? `<div class="countdown">⏱️ <span id="cdMorning">${morningCountdownTime}</span></div>`
            : '';
        const countdownTwo = extraStatus
            ? `<div class="countdown">⏱️ <span id="cdExtra">${kwCountdownTime}</span></div>`
            : '';

        const morningClass = morningStatus ? 'ok' : 'bad';
        const extraClass = extraStatus ? 'ok' : 'bad';
        const morningSuccess = morningSpans[0]?.textContent?.trim() || '0';
        const morningRemain = morningSpans[1]?.textContent?.trim() || '0';
        const extraSuccess = extraSpans[0]?.textContent?.trim() || '0';
        const extraRemain = extraSpans[1]?.textContent?.trim() || '0';

        let refreshTimer = null;

        // 弹窗
        (function () {
            const style = document.createElement('style');
            style.textContent = `
                #checkin-mask{
                    position:fixed; inset:0; display:none; justify-content:center; align-items:center;
                    background:rgba(0,0,0,.35); z-index:99999;
                }
                #checkin-box{
                    box-sizing:border-box; width:min(460px, calc(100vw - 24px));
                    max-height:86vh; overflow-y:auto; overscroll-behavior:contain;
                    background:#fff; border-radius:14px; padding:20px;
                    box-shadow:0 10px 40px rgba(0,0,0,.3); color:#333;
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
                    font-size:15px; line-height:1.5; animation:checkinIn .3s ease-out;
                }
                @keyframes checkinIn{from{opacity:0;transform:translateY(-24px)}to{opacity:1;transform:translateY(0)}}
                #checkin-box h1{text-align:center; font-size:19px; margin:0 0 4px;}
                #checkin-box .updated{text-align:center; color:#9aa0a6; font-size:12px; margin:0 0 16px;}
                #checkin-box .card{background:#f8f9fa; border-radius:10px; padding:15px; margin-bottom:14px;}
                #checkin-box h3{margin:0 0 8px; font-size:16px;}
                #checkin-box p{margin:4px 0; word-break:break-word;}
                #checkin-box .ok{color:#28a745; font-weight:bold;}
                #checkin-box .bad{color:#dc3545; font-weight:bold;}
                #checkin-box .countdown{
                    margin-top:10px; padding:12px; background:#fff3cd; border-radius:8px;
                    text-align:center; font-size:clamp(20px,7vw,26px); font-weight:bold; color:#856404;
                }
                #checkin-close{
                    display:block; width:100%; height:44px; margin-top:6px; border:0; border-radius:10px;
                    background:linear-gradient(135deg,#1e80ff,#0b6fe6); color:#fff; font-size:16px;
                    font-weight:600; letter-spacing:1px; cursor:pointer;
                    box-shadow:0 4px 12px rgba(11,111,230,.28); transition:.12s ease;
                }
                #checkin-close:hover{filter:brightness(1.08);}
                #checkin-close:active{transform:scale(.99); filter:brightness(.96);}
            `;
            document.head.appendChild(style);

            const mask = document.createElement('div');
            mask.id = 'checkin-mask';

            const box = document.createElement('div');
            box.id = 'checkin-box';
            box.innerHTML = `
                <h1>📋 打卡信息汇总</h1>
                <p class="updated" id="nowTime">${new Date().toLocaleString()}</p>

                <div class="card">
                    <h3>【早打卡】</h3>
                    <p>今日状态：<span class="${morningClass}">${morningStatus_forHuman}</span></p>
                    <p>📊 成功：<strong>${morningSuccess}</strong> 次 ｜ 剩余：<strong>${morningRemain}</strong> 次</p>
                    ${countdownOne}
                </div>

                <div class="card">
                    <h3>【课外打卡】</h3>
                    <p>今日状态：<span class="${extraClass}">${extraStatus_forHuman}</span></p>
                    <p>📊 成功：<strong>${extraSuccess}</strong> 次 ｜ 剩余：<strong>${extraRemain}</strong> 次</p>
                    ${countdownTwo}
                </div>

                <button id="checkin-close">关闭</button>
            `;

            mask.appendChild(box);
            document.body.appendChild(mask);
            mask.style.display = 'flex';

            document.getElementById('checkin-close').onclick = function () {
                mask.style.display = 'none';
                if (refreshTimer) clearInterval(refreshTimer);
            };

            mask.addEventListener('click', function (e) {
                if (e.target === mask) {
                    mask.style.display = 'none';
                    if (refreshTimer) clearInterval(refreshTimer);
                }
            });
        })();

        // 数据刷新
        refreshTimer = setInterval(function () {
            const nowEl = document.getElementById('nowTime');
            if (nowEl) nowEl.textContent = new Date().toLocaleString();

            const morningEl = document.getElementById('cdMorning');
            if (morningEl) morningEl.textContent = morningCountdown();

            const extraEl = document.getElementById('cdExtra');
            if (extraEl) extraEl.textContent = getExtraCountdown();
        }, 1000);

    } catch (error) {
        alert('❌ 获取数据失败：' + error.message);
    }
})();