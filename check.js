// ==UserScript==
// @name         check
// @namespace    hyql-HAUcheckin
// @version      3.1
// @description  打卡查询-脚本采用模块化设计,方便自行改动. 改动后请关闭脚本自动更新或删除顶部参数区@updataURL行,避免覆盖修改. 脚本保留部分开发调试代码(注释),改动脚本时可调用(绝对不是我懒得删了🤫)
// @author       皓月千里
// @run-at       document-end
// @match        https://msign.hau.edu.cn/exercise/main
// @updateURL    https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@v3.2/check.js
// @downloadURL  https://cdn.jsdelivr.net/gh/1hyql/HAU-ExerciseCheck@v3.2/check.js
// @grant        none
// ==/UserScript==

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

function morningCountdown(){
    const morningTime = countdown(morning,five,'倒计时结束后二次打卡');
    return morningTime;
}//5分钟倒计时

function kwStartCountdown(){
    const kwStartTime = countdown(kw,thirty,'即将二次打卡');
    return kwStartTime;
}//30分钟倒计时

function kwEndCountdown(){
    const kwEndTime = countdown(kw,fifty,'请前往B点打卡');
    return kwEndTime;
}//50分钟倒计时

//  输出参数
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
    ? `<p>⏱️倒计时: <span id="cdMorning">${morningCountdownTime}</span></p>`
    : '';
const countdownTwo = extraStatus
    ? `<p>⏱️倒计时: <span id="cdExtra">${kwCountdownTime}</span></p>`
    : '';

//弹窗
(function () {
  const mask = document.createElement('div');
  mask.style.cssText = `
    position: fixed;
    top: 0; right: 0; bottom: 0; left: 0;
    display: none;
    justify-content: center;
    align-items: center;
    background: rgba(0, 0, 0, .5);
    z-index: 99999;
  `;

  const box = document.createElement('div');
  box.style.cssText = `
    background: #fff;
    color: #222;
    padding: 24px;
    border-radius: 10px;
    font-size: 16px;
    min-width: 240px;
    box-shadow: 0 10px 30px rgba(0,0,0,.3);
  `;
  box.innerHTML = `
    <h1>📋 打卡信息汇总</h1>
    <p>当前时间: <span id="nowTime">${new Date().toLocaleString()}</span></p>
    <h2>[早打卡]</h2>
    <p>今日状态: ${morningStatus_forHuman}</p>
    <p>📊 成功:${morningSpans[0].textContent} | 剩余:${morningSpans[1].textContent}</p>
     ${countdownOne}
    <h2>[课外打卡]</h2>
    <p>今日状态: ${extraStatus_forHuman}</p>
    <p>📊 成功:${extraSpans[0].textContent} | 剩余:${extraSpans[1].textContent}</p>
    ${countdownTwo}
    <button id="button-close">关闭</button>
  `;

  mask.appendChild(box);
  document.body.appendChild(mask);

  mask.style.display = 'flex';

  box.querySelector('#button-close').onclick = function () {
    mask.style.display = 'none';
  };

  mask.addEventListener('click', function (e) {
    if (e.target === mask) mask.style.display = 'none';
  });//点击空白处(弹窗外遮罩区域)关闭弹窗,不想要的改这里.此处使用e.target === mask进行条件判定,删除即可(づ｡◕‿‿◕｡)づ
})();
setInterval(function () {
    const nowEl = document.getElementById('nowTime');
    if (nowEl) nowEl.textContent = new Date().toLocaleString();

    const morningEl = document.getElementById('cdMorning');
    if (morningEl) morningEl.textContent = morningCountdown();

    const extraEl = document.getElementById('cdExtra');
    if (extraEl) extraEl.textContent = getExtraCountdown();
}, 1000);
//😴