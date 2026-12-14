// ==UserScript==
// @name         check
// @namespace    hyql-HAUcheckin
// @version      3.4
// @description  打卡查询-脚本采用模块化设计,方便自行改动. 改动后请关闭脚本自动更新或删除顶部参数区@updataURL行,避免覆盖修改. 脚本保留部分开发调试代码(注释),改动脚本时可调用(绝对不是我懒得删了🤫)
// @author       皓月千里
// @run-at       document-end
// @match        https://msign.hau.edu.cn/exercise/main
// @updateURL    https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@main/check.js
// @downloadURL  https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@main/check.js
// @grant        none
// ==/UserScript==

(async () => {
// 参数配置区
//1.URL参数
const morningurl = 'https://msign.hau.edu.cn/exercise/checking';
const morningHistoryurl = 'https://msign.hau.edu.cn/exercise/check_history';
const extraurl = 'https://msign.hau.edu.cn/exercise/kwchecking';
const extraHistoryurl = 'https://msign.hau.edu.cn/exercise/kwcheck_history';
//2.倒计时参数
let morning;//未赋值的两个变量是存储打卡时间的,不要直接删
let kw;
const five = 5*60*1000;
const thirty = 30*60*1000;
const fifty = 50*60*1000;

// 数据获取模块
async function getHTML(url) {
    const response = await fetch(url);
    const html = await response.text();
    return html;
}

// 数据处理模块
//1.当天早打卡状态/时间
const morningHtml = await getHTML(morningurl);
const morningDoc = new DOMParser().parseFromString(morningHtml, 'text/html');
const morningEmpty = morningDoc.querySelector('p.empty');
const morningMeta = morningDoc.querySelector('p.meta');
const morningStatus = morningMeta ? true : false;
if (morningStatus === true){
    morning = morningDoc.querySelector('p.meta').textContent;
}else if (morningStatus === false){}
//console.log(morningStatus);
//console.log(morningTime);
//console.log(doc.querySelector('p.empty'));
//console.log(doc.querySelector('p.meta'));
//console.log(doc.querySelector('p.empty').textContent);
//console.log(doc.querySelector('p.meta').textContent);
//2.早打卡统计
const morningHistoryHtml = await getHTML(morningHistoryurl);
const morningDoc2 = new DOMParser().parseFromString(morningHistoryHtml, 'text/html');
const morningStatistics = morningDoc2.querySelector('section.sum');
const morningSpans = morningDoc2.querySelectorAll('section.sum span');
//console.log(morningSpans[0].textContent);
//3.当天课外打卡状态/时间
const extraHtml = await getHTML(extraurl);
const extraDoc = new DOMParser().parseFromString(extraHtml, 'text/html');
const extraEmpty = extraDoc.querySelector('p.empty');
const extraMeta = extraDoc.querySelector('p.meta');
const extraStatus = extraMeta ? true : false;
if (extraStatus === true){
    kw = extraDoc.querySelector('p.meta').textContent;
}else if (extraStatus === false){}
//4.课外打卡统计
const extraHistoryHtml = await getHTML(extraHistoryurl);
const extraDoc2 = new DOMParser().parseFromString(extraHistoryHtml, 'text/html');
const extraStatistics = extraDoc2.querySelector('section.sum');
const extraSpans = extraDoc2.querySelectorAll('section.sum span');

// 倒计时模块
function countdown (startTime,duration,remind){
    const targetTime = (startTime) + (duration);
    const remaining = targetTime - Date.now();
    if (remaining  <= 0) return (remind);
    const minutes = Math.floor(remaining / 60000);
    const seconds = String(Math.floor((remaining % 60000) / 1000 )).padStart(2, '0');
    const time = `${minutes}:${seconds}`;
    return time;
}

//5分钟倒计时
function morningCountdown(){
    const morningTime = countdown(morning,five,'倒计时结束后二次打卡');
    return morningTime;
}
//30分钟倒计时
function kwStartCountdown(){
    const kwStartTime = countdown(kw,thirty,'即将二次打卡');
    return kwStartTime;
}
//50分钟倒计时
function kwEndCountdown(){
    const kwEndTime = countdown(kw,fifty,'请前往B点打卡');
    return kwEndTime;
}

// 输出参数
let morningStatus_forHuman;
let extraStatus_forHuman;
if (morningStatus === true){
    morningStatus_forHuman = '已打卡';
}else if (morningStatus === false){
    morningStatus_forHuman = '未打卡';
}else {
    morningStatus_forHuman = '数据读取出错';
}

if (extraStatus === true){
    extraStatus_forHuman = '已打卡';
}else if (extraStatus === false){
    extraStatus_forHuman = '未打卡';
}else {
    extraStatus_forHuman = '数据读取出错';
}

const morningCountdownTime = morningCountdown();
const extraFirstTime = kwStartCountdown();
const extraSecondTime = kwEndCountdown();

function getExtraCountdown() {
    return Date.now() < kw + thirty ? kwStartCountdown() : kwEndCountdown();
}
const kwCountdownTime = extraStatus ? getExtraCountdown() : '';

const countdownOne = morningStatus
    ? `<div class="countdown">⏱️ <span id="cdMorning">${morningCountdownTime}</span></div>`
    : '';
const countdownTwo = extraStatus
    ? `<div class="countdown">⏱️ <span id="cdExtra">${kwCountdownTime}</span></div>`
    : '';

const morningClass = morningStatus ? 'ok' : 'bad';
const extraClass = extraStatus ? 'ok' : 'bad';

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
      <p>📊 成功：<strong>${morningSpans[0].textContent}</strong> 次 ｜ 剩余：<strong>${morningSpans[1].textContent}</strong> 次</p>
      ${countdownOne}
    </div>

    <div class="card">
      <h3>【课外打卡】</h3>
      <p>今日状态：<span class="${extraClass}">${extraStatus_forHuman}</span></p>
      <p>📊 成功：<strong>${extraSpans[0].textContent}</strong> 次 ｜ 剩余：<strong>${extraSpans[1].textContent}</strong> 次</p>
      ${countdownTwo}
    </div>

    <button id="checkin-close">关闭</button>
  `;

  mask.appendChild(box);
  document.body.appendChild(mask);
  mask.style.display = 'flex';

  document.getElementById('checkin-close').onclick = function () {
    mask.style.display = 'none';
  };

  mask.addEventListener('click', function (e) {
    if (e.target === mask) mask.style.display = 'none';
  });
})();

// 数据刷新
setInterval(function () {
    const nowEl = document.getElementById('nowTime');
    if (nowEl) nowEl.textContent = new Date().toLocaleString();

    const morningEl = document.getElementById('cdMorning');
    if (morningEl) morningEl.textContent = morningCountdown();

    const extraEl = document.getElementById('cdExtra');
    if (extraEl) extraEl.textContent = getExtraCountdown();
}, 1000);
//😴
})();