/**
 * Compiles wugniu/rime-yahwe_zaonhe (`yahwe_zaonhe.dict.yaml`) into compact TSV files
 * covering both Traditional and common Simplified Chinese characters.
 *
 * Output:
 *   - data/yahwe_chars.tsv  (char \t yahwe)
 *   - data/yahwe_words.tsv  (word \t yahwe)
 *
 * Also checks coverage of every entry in src/data/shanghai_map.js and prints
 * a JSON lookup so curated mappings stay 100% faithful to yahwe_zaonhe.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHANGHAI_MAP } from '../src/data/shanghai_map.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const rawFile = path.join(root, 'raw_dicts', 'yahwe_zaonhe.dict.yaml');
const outDir = path.join(root, 'data');

// Common Simplified -> Traditional mapping covering shanghai_map.js + high-frequency daily chars
const S2T = {
  '侬': '儂', '头': '頭', '边': '邊', '为': '為', '办': '辦', '呒': '嘸', '没': '沒',
  '来': '來', '赛': '賽', '对': '對', '晓': '曉', '认': '認', '欢': '歡', '厌': '厭',
  '还': '還', '讲': '講', '闲': '閒', '话': '話', '轧': '軋', '觉': '覺', '寻': '尋',
  '摆': '擺', '拨': '撥', '帮': '幫', '应': '應', '记': '記', '脱': '脫', '转': '轉',
  '动': '動', '骂': '罵', '点': '點', '闹': '鬧', '谈': '談', '伤': '傷', '风': '風',
  '悭': '慳', '铜': '銅', '钿': '鈿', '见': '見', '试': '試', '吓': '嚇', '饿': '餓',
  '热': '熱', '结': '結', '戆': '戇', '关': '關', '赞': '讚', '蛮': '蠻', '额': '額',
  '劲': '勁', '难': '難', '鲜': '鮮', '开': '開', '门': '門', '刚': '剛', '规': '規',
  '侪': '儕', '过': '過', '谢': '謝', '紧': '緊', '问': '問', '题': '題', '会': '會',
  '当': '當', '灶': '竈', '间': '間', '爷': '爺', '妈': '媽', '学': '學', '场': '場',
  '饭': '飯', '鸡': '雞', '说': '說', '个': '個', '这': '這', '里': '裡', '体': '體',
  '样': '樣', '几': '幾', '处': '處', '买': '買', '卖': '賣', '钱': '錢', '电': '電',
  '车': '車', '气': '氣', '烧': '燒', '烫': '燙', '干': '乾', '净': '淨', '脏': '髒',
  '声': '聲', '听': '聽', '响': '響', '张': '張', '红': '紅', '绿': '綠', '蓝': '藍',
  '黄': '黃', '岁': '歲', '时': '時', '经': '經', '总': '總', '从': '從', '号': '號',
  '实': '實', '际': '際', '进': '進', '错': '錯', '识': '識', '坏': '壞', '给': '給',
  '谁': '誰', '无': '無', '么': '麼', '让': '讓', '只': '隻', '条': '條', '双': '雙',
  '块': '塊', '万': '萬', '亿': '億', '两': '兩', '别': '別', '顶': '頂', '却': '卻',
  '绝': '絕', '画': '畫', '书': '書', '写': '寫', '读': '讀', '译': '譯', '网': '網',
  '络': '絡', '机': '機', '脑': '腦', '视': '視', '频': '頻', '讯': '訊', '乐': '樂',
  '游': '遊', '戏': '戲', '语': '語', '词': '詞', '单': '單', '价': '價', '贵': '貴',
  '穷': '窮', '宝': '寶', '贝': '貝', '亲': '親', '爱': '愛', '恋': '戀', '婚': '婚',
  '礼': '禮', '节': '節', '猫': '貓', '鱼': '魚', '虾': '蝦', '面': '麵', '汤': '湯',
  '饺': '餃', '馄': '餛', '饨': '飩', '饼': '餅', '糖': '糖', '盐': '鹽', '醋': '醋',
  '酱': '醬', '烟': '煙', '药': '藥', '医': '醫', '师': '師', '课': '課', '业': '業',
  '务': '務', '组': '組', '织': '織', '员': '員', '长': '長', '东': '東', '旧': '舊',
  '广': '廣', '专': '專', '标': '標', '准': '準', '确': '確', '复': '複', '杂': '雜',
  '简': '簡', '类': '類', '种': '種', '质': '質', '变': '變', '换': '換', '轻': '輕',
  '远': '遠', '飞': '飛', '铁': '鐵', '桥': '橋', '园': '園', '区': '區', '镇': '鎮',
  '县': '縣', '国': '國', '华': '華', '沪': '滬', '苏': '蘇', '宁': '寧', '温': '溫',
  '绍': '紹', '兴': '興', '锡': '錫', '请': '請', '议': '議', '论': '論', '证': '證',
  '该': '該', '调': '調', '谋': '謀', '护': '護', '骗': '騙', '请': '請', '骑': '騎',
  '赶': '趕', '迟': '遲', '选': '選', '适': '適', '邮': '郵', '邻': '鄰', '钟': '鐘',
  '镜': '鏡', '闪': '閃', '阴': '陰', '阳': '陽', '阵': '陣', '随': '隨', '隐': '隱',
  '云': '雲', '灵': '靈', '静': '靜', '韩': '韓', '韵': '韻', '页': '頁', '项': '項',
  '顺': '順', '须': '須', '顾': '顧', '显': '顯', '餐': '餐', '饮': '飲', '养': '養',
  '余': '餘', '馆': '館', '马': '馬', '松': '鬆', '鸟': '鳥', '鸣': '鳴', '丽': '麗',
  '齐': '齊', '齿': '齒', '龙': '龍', '龟': '龜', '烂': '爛', '满': '滿', '够': '夠',
  '劳': '勞', '发': '發', '现': '現', '实': '實', '后': '後', '台': '臺', '吃': '吃',
  '国': '國', '内': '內', '外': '外', '与': '與', '为': '為', '书': '書', '么': '麼',
  '们': '們', '儿': '兒', '两': '兩', '优': '優', '伟': '偉', '传': '傳', '伤': '傷',
  '体': '體', '停': '停', '像': '像', '凉': '涼', '几': '幾', '刮': '颳', '则': '則',
  '剧': '劇', '办': '辦', '务': '務', '劳': '勞', '区': '區', '历': '曆', '压': '壓',
  '双': '雙', '叹': '嘆', '吗': '嗎', '员': '員', '响': '響', '哭': '哭', '唱': '唱',
  '团': '團', '图': '圖', '圆': '圓', '圈': '圈', '场': '場', '坏': '壞', '声': '聲',
  '处': '處', '备': '備', '够': '夠', '夹': '夾', '实': '實', '宠': '寵', '宽': '寬',
  '导': '導', '层': '層', '岁': '歲', '帮': '幫', '带': '帶', '庆': '慶', '库': '庫',
  '废': '廢', '弯': '彎', '归': '歸', '强': '強', '当': '當', '径': '徑', '忆': '憶',
  '态': '態', '总': '總', '恋': '戀', '恶': '惡', '惊': '驚', '战': '戰', '户': '戶',
  '扬': '揚', '护': '護', '报': '報', '担': '擔', '拟': '擬', '挤': '擠', '损': '損',
  '捡': '撿', '换': '換', '据': '據', '摆': '擺', '摊': '攤', '数': '數', '断': '斷',
  '无': '無', '时': '時', '显': '顯', '晒': '曬', '暂': '暫', '机': '機', '杀': '殺',
  '杂': '雜', '条': '條', '极': '極', '构': '構', '析': '析', '标': '標', '栈': '棧',
  '样': '樣', '档': '檔', '桥': '橋', '检': '檢', '欢': '歡', '残': '殘', '毕': '畢',
  '汇': '匯', '汉': '漢', '注': '注', '泼': '潑', '泽': '澤', '洗': '洗', '活': '活',
  '浅': '淺', '测': '測', '浑': '渾', '济': '濟', '涨': '漲', '淹': '淹', '温': '溫',
  '湾': '灣', '湿': '濕', '滚': '滾', '满': '滿', '漂': '漂', '漏': '漏', '漫': '漫',
  '点': '點', '烂': '爛', '烧': '燒', '热': '熱', '煮': '煮', '爱': '愛', '爷': '爺',
  '牵': '牽', '独': '獨', '狭': '狹', '猎': '獵', '猪': '豬', '猫': '貓', '环': '環',
  '现': '現', '产': '產', '画': '畫', '疗': '療', '痒': '癢', '痛': '痛', '皱': '皺',
  '盏': '盞', '盘': '盤', '码': '碼', '砖': '磚', '离': '離', '种': '種', '稳': '穩',
  '究': '究', '穷': '窮', '窗': '窗', '窝': '窩', '笔': '筆', '简': '簡', '篮': '籃',
  '粉': '粉', '糖': '糖', '糊': '糊', '紧': '緊', '累': '累', '红': '紅', '约': '約',
  '级': '級', '纯': '純', '纸': '紙', '线': '線', '练': '練', '组': '組', '细': '細',
  '终': '終', '经': '經', '绑': '綁', '结': '結', '给': '給', '络': '絡', '统': '統',
  '继': '繼', '续': '續', '绳': '繩', '维': '維', '绿': '綠', '缓': '緩', '编': '編',
  '罚': '罰', '置': '置', '罗': '羅', '老': '老', '耸': '聳', '聋': '聾', '职': '職',
  '联': '聯', '聪': '聰', '肠': '腸', '肤': '膚', '肥': '肥', '肩': '肩', '肿': '腫',
  '腰': '腰', '脸': '臉', '脏': '髒', '脑': '腦', '脚': '腳', '腾': '騰', '舍': '捨',
  '舰': '艦', '节': '節', '菜': '菜', '葱': '蔥', '薄': '薄', '藏': '藏', '虾': '蝦',
  '蚁': '蟻', '补': '補', '装': '裝', '裤': '褲', '规': '規', '觉': '覺', '触': '觸',
  '认': '認', '订': '訂', '计': '計', '记': '記', '训': '訓', '设': '設', '访': '訪',
  '许': '許', '诉': '訴', '评': '評', '识': '識', '词': '詞', '诚': '誠', '话': '話',
  '语': '語', '误': '誤', '说': '說', '请': '請', '读': '讀', '谁': '誰', '课': '課',
  '谢': '謝', '谣': '謠', '谦': '謙', '讲': '講', '谨': '謹', '账': '賬', '贫': '貧',
  '购': '購', '贴': '貼', '贵': '貴', '贷': '貸', '费': '費', '资': '資', '赚': '賺',
  '赖': '賴', '赢': '贏', '赵': '趙', '跃': '躍', '跌': '跌', '跨': '跨', '路': '路',
  '跳': '跳', '车': '車', '轮': '輪', '软': '軟', '轻': '輕', '载': '載', '辆': '輛',
  '较': '較', '输': '輸', '辞': '辭', '边': '邊', '达': '達', '运': '運', '近': '近',
  '违': '違', '连': '連', '迟': '遲', '迹': '跡', '适': '適', '选': '選', '通': '通',
  '逛': '逛', '遗': '遺', '避': '避', '邻': '鄰', '部': '部', '邮': '郵', '酷': '酷',
  '量': '量', '金': '金', '针': '針', '钓': '釣', '钟': '鐘', '铁': '鐵', '银': '銀',
  '销': '銷', '锁': '鎖', '错': '錯', '锅': '鍋', '键': '鍵', '镜': '鏡', '长': '長',
  '门': '門', '闪': '閃', '闭': '閉', '问': '問', '闲': '閒', '间': '間', '闷': '悶',
  '闹': '鬧', '闻': '聞', '阅': '閱', '队': '隊', '阵': '陣', '阶': '階', '际': '際',
  '陆': '陸', '随': '隨', '险': '險', '隐': '隱', '难': '難', '零': '零', '电': '電',
  '需': '需', '静': '靜', '鞋': '鞋', '顶': '頂', '顺': '順', '须': '須', '顽': '頑',
  '顿': '頓', '预': '預', '领': '領', '颖': '穎', '题': '題', '颜': '顏', '额': '額',
  '风': '風', '飞': '飛', '饭': '飯', '饮': '飲', '饰': '飾', '饼': '餅', '馆': '館',
  '马': '馬', '驾': '駕', '验': '驗', '骗': '騙', '鱼': '魚', '鲜': '鮮', '鸡': '雞',
  '鸭': '鴨', '黄': '黃', '黑': '黑', '齐': '齊', '齿': '齒', '龙': '龍', '龟': '龜',
  '脱': '脫', '冻': '凍', '丢': '丟', '吓': '嚇', '叹': '嘆', '哇': '哇',
  '桩': '樁', '楼': '樓', '墙': '牆', '饱': '飽', '扫': '掃', '懒': '懶',
  '势': '勢', '噜': '嚕', '苏': '蘇', '负': '負', '惯': '慣', '荡': '蕩',
  '泻': '瀉', '晕': '暈', '喷': '噴', '捣': '搗', '浆': '漿', '烦': '煩',
  '瘪': '癟', '槛': '檻', '乡': '鄉', '翘': '翹', '嚣': '囂', '腻': '膩',
  '惨': '慘', '亏': '虧', '呕': '嘔', '拢': '攏', '馒': '饅', '萝': '蘿',
  '绒': '絨', '伞': '傘', '贼': '賊', '妇': '婦', '钞': '鈔', '习': '習',
  '缘': '緣', '颈': '頸', '泪': '淚', '馋': '饞', '苍': '蒼', '蝇': '蠅',
  '逻': '邏', '辑': '輯', '丝': '絲', '举': '舉', '疯': '瘋', '麦': '麥',
  '掼': '摜', '偷': '偷', '欺': '欺', '将': '將', '菠': '菠', '帚': '帚',
  '喉': '喉', '咙': '嚨', '嚏': '嚏', '乱': '亂',
  '军': '軍', '蒋': '蔣', '吴': '吳', '尔': '爾', '卢': '盧', '圣': '聖',
  '杰': '傑', '亚': '亞', '兰': '蘭', '凯': '凱', '伦': '倫', '玛': '瑪',
  '陈': '陳', '杨': '楊', '孙': '孫', '郑': '鄭', '冯': '馮', '邓': '鄧',
  '吕': '呂', '庄': '莊', '鲁': '魯', '韦': '韋', '汉': '漢', '申': '申',
};

// Enrich S2T with full OpenCC STCharacters.txt (Apache-2.0) so virtually ALL
// 8,105 common Simplified Chinese characters get authentic yahwe_zaonhe readings.
const openccPath = path.join(root, 'raw_dicts', 'STCharacters.txt');
if (fs.existsSync(openccPath)) {
  const ocLines = fs.readFileSync(openccPath, 'utf8').split(/\r?\n/);
  for (const line of ocLines) {
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length < 2) continue;
    const s = parts[0].trim();
    const tList = parts[1].trim().split(/\s+/).filter(Boolean);
    if (s && tList.length > 0 && !S2T[s]) {
      S2T[s] = tList[0];
    }
  }
}

// Reverse Trad -> Simp (for indexing yahwe multi-char words under simplified keys too)
const T2S = {};
for (const [s, t] of Object.entries(S2T)) {
  if (!T2S[t]) T2S[t] = s;
}

function toTrad(str) {
  return [...str].map((c) => S2T[c] || c).join('');
}

function toSimp(str) {
  return [...str].map((c) => T2S[c] || c).join('');
}

// Parse yahwe_zaonhe.dict.yaml
const lines = fs.readFileSync(rawFile, 'utf8').split(/\r?\n/);
const charBest = new Map();
const wordBest = new Map();
let inData = false;

for (const line of lines) {
  if (!inData) {
    if (line.trim() === '...') inData = true;
    continue;
  }
  if (!line || line.startsWith('#')) continue;
  const parts = line.split('\t');
  if (parts.length < 2) continue;
  const word = parts[0].trim();
  // Clean internal apostrophes like "a 'la" -> "a la" for readability while keeping natural yahwe spelling
  const py = parts[1].trim().replace(/'/g, '').replace(/\s+/g, ' ');
  if (!word || !py) continue;
  const weight = parts[2] ? Number(parts[2].trim()) || 0 : 0;

  if ([...word].length === 1) {
    const prev = charBest.get(word);
    if (!prev || weight > prev.weight) {
      charBest.set(word, { py, weight });
    }
    const simp = T2S[word];
    if (simp && simp !== word) {
      const sprev = charBest.get(simp);
      if (!sprev || weight > sprev.weight) {
        charBest.set(simp, { py, weight });
      }
    }
  } else {
    const prev = wordBest.get(word);
    if (!prev || weight > prev.weight) {
      wordBest.set(word, { py, weight });
    }
    const simpW = toSimp(word);
    if (simpW !== word) {
      const sprev = wordBest.get(simpW);
      if (!sprev || weight > sprev.weight) {
        wordBest.set(simpW, { py, weight });
      }
    }
  }
}

// Ensure simplified variants exist for every S2T mapping if its trad exists
for (const [s, t] of Object.entries(S2T)) {
  if (!charBest.has(s) && charBest.has(t)) {
    charBest.set(s, charBest.get(t));
  }
}

// Handle a couple of classic Shanghainese colloquial chars absent from older char tables
const manualChars = {
  '嗨': 'he',
  '啥': 'sa',
  '伐': 'vaeh',
  '覅': 'viau',
  '搿': 'geh',
  '呒': 'm',
  '倷': 'na',
  '侬': 'non',
  '为': 'we',
  '覺': 'kau',
};
for (const [ch, py] of Object.entries(manualChars)) {
  if (!charBest.has(ch)) charBest.set(ch, { py, weight: 100000 });
}

// Prefer colloquial reading for high-frequency words where yahwe_zaonhe lists literary/unweighted first
// Also fixes Shanghainese "二" preference: default nyi (not literary r), and lian (两) in 2附中/2号线/211/2楼/2百/etc.
charBest.set('二', { py: 'nyi', weight: 999999 });
charBest.set('讲', { py: 'kaon', weight: 999999 });
charBest.set('講', { py: 'kaon', weight: 999999 });
charBest.set('𢶀', { py: 'sau', weight: 999999 });
const wordOverrides = {
  '哪能讲': 'na nen kaon',
  '介许多': 'ka shi tu',
  '噶许多': 'ka shi tu',
  '搿许多': 'geh shi tu',
  '伊许多': 'i shi tu',
  '二十': 'nyi zeh',
  '大饼': 'du pin',
  '大衣': 'du i',
  '大人': 'du nyin',
  '自家': 'zy ka',
  '徐家汇': 'zi ka we',
  '白相': 'bah sian',
  '白菜': 'bah tshe',
  '白天': 'bah thie',
  '明白': 'min bah',
  '白色': 'beh seh',
  '坦白': 'thae beh',
  '白金': 'beh cin',
  '昨日': 'zoh nyih',
  '前日': 'zi nyih',
  '后日': 'gheu nyih',
  '日头': 'nyih deu',
  '困觉': 'khuen kau',
  '困覺': 'khuen kau',
  '为啥': 'we sa',
  '难为情': 'ne we zin',
  '特为': 'deh we',
  '勒海': 'leh he',
  '勒嗨': 'leh he',
  '呒没': 'm meh',
  '阿拉': 'a la',
  '豪𢶀': 'ghau sau',
  '𢶀': 'sau',
  '吴曦': 'ng shi',
  '蒋圣龙': 'tsian sen lon',
  '八万人': 'paeh vae nyin',
  '申花': 'sen ho',
  '上海申花': 'zaon he sen ho',
  '申花是冠军': 'sen ho zy kuoe ciun',
  '不狂不放不申花': 'feh guaon feh faon feh sen ho',
  '朱辰杰': 'tsyu zen jih',
  '阿尔贝茨': 'a el pe zy',
  '斯卢茨基': 'sy lu zy ci',
  // Colloquial "二" -> "lian" (两) in modern Shanghai speech
  '华师大二附中': 'ho sy da lian vu tson',
  '二附中': 'lian vu tson',
  '二号线': 'lian ghau sie',
  '二幺幺': 'lian yau yau',
  '二楼': 'lian leu',
  '二樓': 'lian leu',
  '二百': 'lian pah',
  '二千': 'lian tshie',
  '二万': 'lian vae',
  '二萬': 'lian vae',
  '二号': 'lian ghau',
  '二號': 'lian ghau',
  '二中': 'lian tson',
  '二班': 'lian pae',
  '二年级': 'lian nye cih',
  '二马路': 'lian mo lu',
  '二院': 'lian yoe',
  '二倍': 'lian pe',
  '二百五': 'lian pah ng',
  '二两': 'lian lian',
  '二路': 'lian lu',
  '十二': 'zeh nyi',
  '第二': 'di nyi',
  '一二三': 'ih nyi sae',
  '礼拜二': 'li pa nyi',
  '星期二': 'sin ci nyi',
  '一大清早': 'ih da tshin tsau',
  '大清早': 'da tshin tsau',
};
for (const [w, py] of Object.entries(wordOverrides)) {
  wordBest.set(w, { py, weight: 999999 });
}

// Write compact TSVs
const charLines = [...charBest.entries()].map(([ch, info]) => `${ch}\t${info.py}`);
fs.writeFileSync(path.join(outDir, 'yahwe_chars.tsv'), charLines.join('\n') + '\n', 'utf8');

const wordLines = [...wordBest.entries()].map(([w, info]) => `${w}\t${info.py}`);
fs.writeFileSync(path.join(outDir, 'yahwe_words.tsv'), wordLines.join('\n') + '\n', 'utf8');

function lookupYahwe(word) {
  if (wordBest.has(word)) return wordBest.get(word).py;
  const trad = toTrad(word);
  if (wordBest.has(trad)) return wordBest.get(trad).py;
  const out = [];
  for (const ch of word) {
    const c = charBest.get(ch) || charBest.get(S2T[ch]);
    if (!c) return '';
    out.push(c.py);
  }
  return out.join(' ');
}

let covered = 0;
const missingWords = [];
const sampleChecks = [];
for (const e of SHANGHAI_MAP) {
  const y = lookupYahwe(e.word);
  if (y) {
    covered += 1;
    if (['侬好', '晓得', '勿晓得', '阿拉', '覅', '白相', '差头', '啥辰光', '哪能', '今朝夜里', '适意', '结棍', '邋遢', '水门汀', '白脱', '汏浴', '困觉', '吃力', '小囡', '铜钿', '清爽', '勒嗨'].includes(e.word)) {
      sampleChecks.push(`${e.word} -> ${y}`);
    }
  } else {
    missingWords.push(e.word);
  }
}

console.log(`Built data/yahwe_chars.tsv: ${charLines.length} chars`);
console.log(`Built data/yahwe_words.tsv: ${wordLines.length} multi-char words`);
console.log(`shanghai_map coverage: ${covered}/${SHANGHAI_MAP.length} (${missingWords.length} missing: ${missingWords.join(', ')})`);
console.log('Sample yahwe readings:\n  ' + [...new Set(sampleChecks)].join('\n  '));
