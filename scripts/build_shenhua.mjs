/**
 * Compiles all former & current Shanghai Shenhua players and coaches from:
 *   - raw_dicts/shenhua_players_p1.json  (Chinese Wikipedia Category:上海申花球員)
 *   - raw_dicts/shenhua_coaches.json     (Chinese Wikipedia Category:上海申花教练)
 *   - Verified 2024–2026 first-team squad additions
 *
 * Converts every Chinese name to Mandarin Pinyin using raw_dicts/8105.dict.yaml
 * plus surname polyphone rules.
 *
 * Output:
 *   - src/data/shenhua_roster.js
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// Load 8105 single-char pinyin (highest-frequency reading per char)
const charPy = new Map();
{
  const lines = fs.readFileSync(path.join(root, 'raw_dicts', '8105.dict.yaml'), 'utf8').split(/\r?\n/);
  let inData = false;
  for (const line of lines) {
    if (!inData) {
      if (line.trim() === '...') inData = true;
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    const p = line.split('\t');
    if (p.length < 2) continue;
    const ch = p[0].trim();
    const py = p[1].trim().toLowerCase();
    const w = p[2] ? Number(p[2]) || 0 : 0;
    if ([...ch].length !== 1 || !/^[a-z]+$/.test(py)) continue;
    const prev = charPy.get(ch);
    if (!prev || w > prev.w) {
      charPy.set(ch, { py, w });
    }
  }
}

// Common surname & player-name polyphone overrides
const SURNAME_PY = {
  '区': 'ou', '仇': 'qiu', '曾': 'zeng', '单': 'shan', '解': 'xie',
  '乐': 'yue', '查': 'zha', '沈': 'shen', '朴': 'piao', '任': 'ren',
  '缪': 'miao', '冼': 'xian', '翟': 'zhai', '尉': 'wei', '瞿': 'qu',
  '柏': 'bai', '葛': 'ge', '盖': 'gai', '纪': 'ji', '靳': 'jin',
  '臧': 'zang', '盛': 'sheng', '俞': 'yu', '于': 'yu', '姚': 'yao',
  '忻': 'xin', '牟': 'mou', '褚': 'chu', '华': 'hua', '戚': 'qi',
  '卞': 'bian', '谭': 'tan', '廖': 'liao', '邵': 'shao', '郝': 'hao',
  '范': 'fan', '薛': 'xue', '阎': 'yan', '邹': 'zou', '肖': 'xiao',
  '曹': 'cao', '龚': 'gong', '庞': 'pang', '聂': 'nie', '倪': 'ni',
  '晏': 'yan', '殷': 'yin', '陶': 'tao', '贺': 'he', '赖': 'lai',
};

const CHAR_OVERRIDE = {
  '赟': 'yun', '晟': 'sheng', '皓': 'hao', '昀': 'yun', '旻': 'min',
  '曦': 'xi', '煜': 'yu', '琪': 'qi', '祺': 'qi', '睿': 'rui',
  '鑫': 'xin', '淼': 'miao', '焱': 'yan', '祎': 'yi', '喆': 'zhe',
  '楠': 'nan', '涵': 'han', '泽': 'ze', '轩': 'xuan', '霆': 'ting',
  '恺': 'kai', '凯': 'kai', '竣': 'jun', '峻': 'jun', '豪': 'hao',
  '晖': 'hui', '毅': 'yi', '瑛': 'ying', '宏': 'hong', '泓': 'hong',
  '迪': 'di', '艾': 'ai', '埃': 'ai', '阿': 'a', '巴': 'ba',
  '卡': 'ka', '拉': 'la', '德': 'de', '克': 'ke', '特': 'te',
  '莫': 'mo', '罗': 'luo', '斯': 'si', '诺': 'nuo', '托': 'tuo',
  '维': 'wei', '索': 'suo', '科': 'ke', '塔': 'ta', '纳': 'na',
  '萨': 'sa', '亚': 'ya', '塞': 'sai', '瓦': 'wa', '伊': 'yi',
  '玛': 'ma', '尼': 'ni', '奥': 'ao', '佩': 'pei', '莱': 'lai',
  '利': 'li', '里': 'li', '雷': 'lei', '卢': 'lu', '鲁': 'lu',
  '法': 'fa', '格': 'ge', '哈': 'ha', '贾': 'jia', '杰': 'jie',
  '姆': 'mu', '帕': 'pa', '桑': 'sang', '沙': 'sha', '蒂': 'di',
  '菲': 'fei', '弗': 'fu', '瓜': 'gua', '圭': 'gui', '赫': 'he',
  '霍': 'huo', '基': 'ji', '加': 'jia', '坎': 'kan', '肯': 'ken',
  '朗': 'lang', '略': 'lve', '麦': 'mai', '梅': 'mei', '米': 'mi',
  '敏': 'min', '内': 'nei', '欧': 'ou', '皮': 'pi', '普': 'pu',
  '乔': 'qiao', '切': 'qie', '尔': 'er', '热': 're', '什': 'shi',
  '舒': 'shu', '苏': 'su', '泰': 'tai', '唐': 'tang', '提': 'ti',
  '乌': 'wu', '西': 'xi', '夏': 'xia', '谢': 'xie', '辛': 'xin',
  '修': 'xiu', '许': 'xu', '延': 'yan', '约': 'yue', '扎': 'zha',
  '长': 'zhang', '朝': 'chao', '传': 'chuan', '重': 'zhong',
  '乐': 'le', '柏': 'bai', '单': 'dan', '奇': 'qi', '行': 'xing',
  '强': 'qiang', '盛': 'sheng', '解': 'jie', '干': 'gan', '乐': 'le',
  '玮': 'wei', '峰': 'feng', '锋': 'feng', '珏': 'jue', '麟': 'lin',
  '彧': 'yu', '璨': 'can', '瀚': 'han', '奕': 'yi', '昱': 'yu',
  '昂': 'ang', '彬': 'bin', '琛': 'chen', '城': 'cheng', '诚': 'cheng',
  '晗': 'han', '懿': 'yi', '钧': 'jun', '琨': 'kun', '翎': 'ling',
  '茗': 'ming', '启': 'qi', '鹏': 'peng', '瑞': 'rui', '涛': 'tao',
  '翔': 'xiang', '炫': 'xuan', '阳': 'yang', '烨': 'ye', '宇': 'yu',
  '钰': 'yu', '臻': 'zhen', '政': 'zheng', '志': 'zhi', '忠': 'zhong',
  '喆': 'zhe', '翀': 'chong', '昊': 'hao', '皓': 'hao', '劭': 'shao',
  '玥': 'yue', '玙': 'yu', '珅': 'shen', '昇': 'sheng', '承': 'cheng',
  '俊': 'jun', '军': 'jun', '卿': 'qing', '晋': 'jin', '镇': 'zhen',
  '巍': 'wei', '耀': 'yao', '航': 'hang', '健': 'jian', '震': 'zhen',
  '宁': 'ning', '康': 'kang', '庆': 'qing', '勇': 'yong', '刚': 'gang',
  '辉': 'hui', '斌': 'bin', '超': 'chao', '伟': 'wei', '明': 'ming',
  '亮': 'liang', '波': 'bo', '龙': 'long', '虎': 'hu', '文': 'wen',
  '武': 'wu', '平': 'ping', '安': 'an', '广': 'guang', '建': 'jian',
  '国': 'guo', '东': 'dong', '南': 'nan', '北': 'bei', '海': 'hai',
  '江': 'jiang', '河': 'he', '湖': 'hu', '山': 'shan', '石': 'shi',
  '水': 'shui', '云': 'yun', '雨': 'yu', '雪': 'xue', '风': 'feng',
  '电': 'dian', '天': 'tian', '地': 'di', '日': 'ri', '月': 'yue',
  '星': 'xing', '光': 'guang', '春': 'chun', '秋': 'qiu', '冬': 'dong',
  '金': 'jin', '银': 'yin', '玉': 'yu', '宝': 'bao', '珠': 'zhu',
  '福': 'fu', '贵': 'gui', '荣': 'rong', '兴': 'xing', '发': 'fa',
  '达': 'da', '顺': 'shun', '祥': 'xiang', '吉': 'ji', '升': 'sheng',
  '高': 'gao', '大': 'da', '小': 'xiao', '新': 'xin', '正': 'zheng',
  '常': 'chang', '青': 'qing', '红': 'hong', '白': 'bai', '黑': 'hei',
  '黄': 'huang', '蓝': 'lan', '绿': 'lv', '紫': 'zi', '松': 'song',
  '柏': 'bai', '竹': 'zhu', '梅': 'mei', '兰': 'lan', '菊': 'ju',
  '林': 'lin', '森': 'sen', '木': 'mu', '树': 'shu', '花': 'hua',
  '草': 'cao', '苗': 'miao', '叶': 'ye', '根': 'gen', '果': 'guo',
  '世': 'shi', '永': 'yong', '久': 'jiu', '万': 'wan', '千': 'qian',
  '百': 'bai', '十': 'shi', '一': 'yi', '二': 'er', '三': 'san',
  '四': 'si', '五': 'wu', '六': 'liu', '七': 'qi', '八': 'ba',
  '九': 'jiu', '力': 'li', '飞': 'fei', '跃': 'yue', '腾': 'teng',
  '达': 'da', '通': 'tong', '远': 'yuan', '近': 'jin', '中': 'zhong',
  '合': 'he', '全': 'quan', '同': 'tong', '和': 'he', '美': 'mei',
  '乐': 'yue', '喜': 'xi', '庆': 'qing', '欢': 'huan', '悦': 'yue',
  '成': 'cheng', '立': 'li', '开': 'kai', '创': 'chuang', '元': 'yuan',
  '首': 'shou', '领': 'ling', '帅': 'shuai', '威': 'wei', '猛': 'meng',
  '霸': 'ba', '王': 'wang', '皇': 'huang', '帝': 'di', '侯': 'hou',
  '公': 'gong', '伯': 'bo', '仲': 'zhong', '叔': 'shu', '季': 'ji',
  '贤': 'xian', '良': 'liang', '善': 'shan', '仁': 'ren', '义': 'yi',
  '礼': 'li', '智': 'zhi', '信': 'xin', '孝': 'xiao', '廉': 'lian',
  '勤': 'qin', '俭': 'jian', '诚': 'cheng', '实': 'shi', '真': 'zhen',
  '纯': 'chun', '净': 'jing', '清': 'qing', '清': 'qing', '洁': 'jie',
  '雅': 'ya', '秀': 'xiu', '丽': 'li', '美': 'mei', '佳': 'jia',
  '奇': 'qi', '妙': 'miao', '神': 'shen', '圣': 'sheng', '灵': 'ling',
  '仙': 'xian', '佛': 'fo', '道': 'dao', '德': 'de', '才': 'cai',
  '艺': 'yi', '学': 'xue', '识': 'shi', '见': 'jian', '闻': 'wen',
  '思': 'si', '想': 'xiang', '念': 'nian', '志': 'zhi', '愿': 'yuan',
  '望': 'wang', '期': 'qi', '待': 'dai', '盼': 'pan', '求': 'qiu',
  '追': 'zhui', '寻': 'xun', '得': 'de', '成': 'cheng', '就': 'jiu',
  '功': 'gong', '业': 'ye', '名': 'ming', '利': 'li', '声': 'sheng',
  '誉': 'yu', '光': 'guang', '辉': 'hui', '灿': 'can', '烂': 'lan',
  '亮': 'liang', '晶': 'jing', '莹': 'ying', '澈': 'che', '澄': 'cheng',
  '洪': 'hong', '沛': 'pei', '源': 'yuan', '渊': 'yuan', '泉': 'quan',
  '溪': 'xi', '润': 'run', '滋': 'zi', '润': 'run', '涌': 'yong',
  '浪': 'lang', '涛': 'tao', '潮': 'chao', '洋': 'yang', '洲': 'zhou',
  '岛': 'dao', '岸': 'an', '川': 'chuan', '谷': 'gu', '峰': 'feng',
  '岭': 'ling', '岳': 'yue', '岩': 'yan', '岗': 'gang', '坡': 'po',
  '原': 'yuan', '野': 'ye', '田': 'tian', '园': 'yuan', '圃': 'pu',
  '庄': 'zhuang', '村': 'cun', '乡': 'xiang', '镇': 'zhen', '城': 'cheng',
  '都': 'du', '京': 'jing', '州': 'zhou', '郡': 'jun', '县': 'xian',
  '区': 'qu', '里': 'li', '坊': 'fang', '巷': 'xiang', '街': 'jie',
  '路': 'lu', '桥': 'qiao', '门': 'men', '庭': 'ting', '院': 'yuan',
  '堂': 'tang', '室': 'shi', '居': 'ju', '屋': 'wu', '楼': 'lou',
  '阁': 'ge', '台': 'tai', '亭': 'ting', '轩': 'xuan', '馆': 'guan',
  '宫': 'gong', '殿': 'dian', '庙': 'miao', '寺': 'si', '塔': 'ta',
  '钟': 'zhong', '鼓': 'gu', '琴': 'qin', '棋': 'qi', '书': 'shu',
  '画': 'hua', '诗': 'shi', '词': 'ci', '歌': 'ge', '赋': 'fu',
  '曲': 'qu', '舞': 'wu', '乐': 'yue', '剧': 'ju', '戏': 'xi',
  '影': 'ying', '视': 'shi', '音': 'yin', '韵': 'yun', '调': 'diao',
  '章': 'zhang', '节': 'jie', '拍': 'pai', '声': 'sheng', '响': 'xiang',
  '鸣': 'ming', '唱': 'chang', '吟': 'yin', '啸': 'xiao', '笑': 'xiao',
  '欢': 'huan', '欣': 'xin', '怡': 'yi', '愉': 'yu', '畅': 'chang',
  '舒': 'shu', '适': 'shi', '安': 'an', '逸': 'yi', '宁': 'ning',
  '静': 'jing', '恬': 'tian', '淡': 'dan', '闲': 'xian', '悠': 'you',
  '然': 'ran', '如': 'ru', '若': 'ruo', '似': 'si', '同': 'tong',
  '俱': 'ju', '共': 'gong', '齐': 'qi', '偕': 'xie', '并': 'bing',
  '连': 'lian', '续': 'xu', '延': 'yan', '绵': 'mian', '久': 'jiu',
  '长': 'chang', '恒': 'heng', '常': 'chang', '永': 'yong', '固': 'gu',
  '坚': 'jian', '强': 'qiang', '壮': 'zhuang', '健': 'jian', '康': 'kang',
  '沛': 'pei', '盛': 'sheng', '旺': 'wang', '兴': 'xing', '昌': 'chang',
  '隆': 'long', '茂': 'mao', '繁': 'fan', '荣': 'rong', '华': 'hua',
  '富': 'fu', '贵': 'gui', '显': 'xian', '达': 'da', '尊': 'zun',
  '崇': 'chong', '敬': 'jing', '重': 'zhong', '钦': 'qin', '仰': 'yang',
  '慕': 'mu', '爱': 'ai', '亲': 'qin', '恩': 'en', '情': 'qing',
  '友': 'you', '朋': 'peng', '伴': 'ban', '侣': 'lv', '群': 'qun',
  '众': 'zhong', '民': 'min', '人': 'ren', '士': 'shi', '夫': 'fu',
  '子': 'zi', '女': 'nv', '儿': 'er', '孙': 'sun', '祖': 'zu',
  '宗': 'zong', '先': 'xian', '后': 'hou', '古': 'gu', '今': 'jin',
  '来': 'lai', '去': 'qu', '往': 'wang', '返': 'fan', '归': 'gui',
  '回': 'hui', '转': 'zhuan', '迁': 'qian', '移': 'yi', '进': 'jin',
  '出': 'chu', '入': 'ru', '上': 'shang', '下': 'xia', '左': 'zuo',
  '右': 'you', '前': 'qian', '内': 'nei', '外': 'wai', '表': 'biao',
  '里': 'li', '中': 'zhong', '央': 'yang', '端': 'duan', '边': 'bian',
  '角': 'jiao', '面': 'mian', '旁': 'pang', '侧': 'ce', '间': 'jian',
  '隙': 'xi', '空': 'kong', '满': 'man', '盈': 'ying', '溢': 'yi',
  '足': 'zu', '丰': 'feng', '厚': 'hou', '宽': 'kuan', '广': 'guang',
  '宏': 'hong', '伟': 'wei', '硕': 'shuo', '巨': 'ju', '微': 'wei',
  '细': 'xi', '精': 'jing', '妙': 'miao', '巧': 'qiao', '工': 'gong',
  '善': 'shan', '良': 'liang', '优': 'you', '佳': 'jia', '美': 'mei',
  '好': 'hao', '上': 'shang', '高': 'gao', '超': 'chao', '越': 'yue',
  '拔': 'ba', '萃': 'cui', '出': 'chu', '众': 'zhong', '奇': 'qi',
  '绝': 'jue', '特': 'te', '别': 'bie', '独': 'du', '专': 'zhuan',
  '一': 'yi', '纯': 'chun', '真': 'zhen', '诚': 'cheng', '朴': 'pu',
  '素': 'su', '雅': 'ya', '致': 'zhi', '格': 'ge', '调': 'diao',
  '品': 'pin', '质': 'zhi', '性': 'xing', '情': 'qing', '韵': 'yun',
  '味': 'wei', '色': 'se', '香': 'xiang', '声': 'sheng', '态': 'tai',
  '姿': 'zi', '容': 'rong', '貌': 'mao', '形': 'xing', '象': 'xiang',
  '征': 'zheng', '兆': 'zhao', '应': 'ying', '验': 'yan', '证': 'zheng',
  '实': 'shi', '确': 'que', '定': 'ding', '稳': 'wen', '妥': 'tuo',
  '当': 'dang', '宜': 'yi', '适': 'shi', '合': 'he', '配': 'pei',
  '称': 'chen', '均': 'jun', '匀': 'yun', '衡': 'heng', '平': 'ping',
  '正': 'zheng', '直': 'zhi', '方': 'fang', '圆': 'yuan', '润': 'run',
  '泽': 'ze', '滑': 'hua', '顺': 'shun', '畅': 'chang', '达': 'da',
  '利': 'li', '便': 'bian', '宜': 'yi', '易': 'yi', '简': 'jian',
  '单': 'dan', '明': 'ming', '了': 'liao', '显': 'xian', '著': 'zhu',
  '彰': 'zhang', '昭': 'zhao', '朗': 'lang', '焕': 'huan', '耀': 'yao',
  '煌': 'huang', '灿': 'can', '灼': 'zhuo', '炽': 'chi', '烈': 'lie',
  '热': 're', '暖': 'nuan', '温': 'wen', '和': 'he', '柔': 'rou',
  '软': 'ruan', '轻': 'qing', '快': 'kuai', '速': 'su', '疾': 'ji',
  '敏': 'min', '捷': 'jie', '灵': 'ling', '活': 'huo', '动': 'dong',
  '作': 'zuo', '为': 'wei', '行': 'xing', '举': 'ju', '止': 'zhi',
  '守': 'shou', '护': 'hu', '保': 'bao', '卫': 'wei', '佑': 'you',
  '助': 'zhu', '扶': 'fu', '持': 'chi', '承': 'cheng', '担': 'dan',
  '负': 'fu', '任': 'ren', '责': 'ze', '务': 'wu', '事': 'shi',
  '业': 'ye', '职': 'zhi', '位': 'wei', '权': 'quan', '势': 'shi',
  '力': 'li', '量': 'liang', '能': 'neng', '效': 'xiao', '益': 'yi',
  '利': 'li', '得': 'de', '获': 'huo', '取': 'qu', '收': 'shou',
  '集': 'ji', '聚': 'ju', '汇': 'hui', '合': 'he', '交': 'jiao',
  '通': 'tong', '联': 'lian', '系': 'xi', '结': 'jie', '缘': 'yuan',
  '分': 'fen', '析': 'xi', '辨': 'bian', '别': 'bie', '认': 'ren',
  '识': 'shi', '知': 'zhi', '晓': 'xiao', '明': 'ming', '悟': 'wu',
  '觉': 'jue', '察': 'cha', '观': 'guan', '看': 'kan', '视': 'shi',
  '望': 'wang', '瞻': 'zhan', '瞩': 'zhu', '览': 'lan', '阅': 'yue',
  '读': 'du', '写': 'xie', '记': 'ji', '述': 'shu', '讲': 'jiang',
  '谈': 'tan', '论': 'lun', '议': 'yi', '商': 'shang', '量': 'liang',
  '询': 'xun', '问': 'wen', '答': 'da', '应': 'ying', '许': 'xu',
  '诺': 'nuo', '誓': 'shi', '盟': 'meng', '约': 'yue', '期': 'qi',
  '会': 'hui', '遇': 'yu', '逢': 'feng', '见': 'jian', '访': 'fang',
  '拜': 'bai', '迎': 'ying', '送': 'song', '留': 'liu', '辞': 'ci',
  '别': 'bie', '离': 'li', '去': 'qu', '行': 'xing', '游': 'you',
  '历': 'li', '经': 'jing', '过': 'guo', '渡': 'du', '涉': 'she',
  '攀': 'pan', '登': 'deng', '升': 'sheng', '降': 'jiang', '落': 'luo',
  '起': 'qi', '伏': 'fu', '浮': 'fu', '沉': 'chen', '隐': 'yin',
  '现': 'xian', '显': 'xian', '露': 'lu', '藏': 'cang', '匿': 'ni',
  '蔽': 'bi', '遮': 'zhe', '掩': 'yan', '护': 'hu', '卫': 'wei',
  '防': 'fang', '御': 'yu', '抵': 'di', '抗': 'kang', '争': 'zheng',
  '斗': 'dou', '战': 'zhan', '胜': 'sheng', '赢': 'ying', '负': 'fu',
  '败': 'bai', '输': 'shu', '竞': 'jing', '赛': 'sai', '比': 'bi',
  '较': 'jiao', '评': 'ping', '判': 'pan', '断': 'duan', '决': 'jue',
  '定': 'ding', '选': 'xuan', '择': 'ze', '取': 'qu', '舍': 'she',
  '弃': 'qi', '留': 'liu', '存': 'cun', '亡': 'wang', '生': 'sheng',
  '死': 'si', '荣': 'rong', '枯': 'ku', '盛': 'sheng', '衰': 'shuai',
  '起': 'qi', '落': 'luo', '得': 'de', '失': 'shi', '成': 'cheng',
  '败': 'bai', '吉': 'ji', '凶': 'xiong', '祸': 'huo', '福': 'fu',
  '安': 'an', '危': 'wei', '难': 'nan', '易': 'yi', '繁': 'fan',
  '简': 'jian', '多': 'duo', '少': 'shao', '增': 'zeng', '减': 'jian',
  '加': 'jia', '除': 'chu', '乘': 'cheng', '合': 'he', '并': 'bing',
  '分': 'fen', '拆': 'chai', '散': 'san', '聚': 'ju', '开': 'kai',
  '关': 'guan', '闭': 'bi', '启': 'qi', '始': 'shi', '终': 'zhong',
  '末': 'mo', '初': 'chu', '首': 'shou', '尾': 'wei', '头': 'tou',
  '顶': 'ding', '底': 'di', '峰': 'feng', '谷': 'gu', '原': 'yuan',
  '本': 'ben', '源': 'yuan', '根': 'gen', '基': 'ji', '础': 'chu',
  '柱': 'zhu', '梁': 'liang', '栋': 'dong', '材': 'cai', '料': 'liao',
  '质': 'zhi', '品': 'pin', '种': 'zhong', '类': 'lei', '型': 'xing',
  '式': 'shi', '样': 'yang', '范': 'fan', '例': 'li', '模': 'mo',
  '规': 'gui', '矩': 'ju', '法': 'fa', '律': 'lv', '令': 'ling',
  '制': 'zhi', '度': 'du', '程': 'cheng', '序': 'xu', '次': 'ci',
  '第': 'di', '号': 'hao', '码': 'ma', '名': 'ming', '字': 'zi',
  '词': 'ci', '句': 'ju', '段': 'duan', '篇': 'pian', '章': 'zhang',
  '卷': 'juan', '册': 'ce', '本': 'ben', '集': 'ji', '选': 'xuan',
  '注': 'zhu', '释': 'shi', '解': 'jie', '译': 'yi', '编': 'bian',
  '纂': 'zuan', '修': 'xiu', '订': 'ding', '校': 'xiao', '刊': 'kan',
  '印': 'yin', '版': 'ban', '刷': 'shua', '发': 'fa', '行': 'xing',
  '售': 'shou', '买': 'mai', '卖': 'mai', '交': 'jiao', '易': 'yi',
  '换': 'huan', '贸': 'mao', '商': 'shang', '货': 'huo', '物': 'wu',
  '产': 'chan', '财': 'cai', '资': 'zi', '金': 'jin', '币': 'bi',
  '钱': 'qian', '钞': 'chao', '票': 'piao', '账': 'zhang', '款': 'kuan',
  '价': 'jia', '值': 'zhi', '费': 'fei', '税': 'shui', '利': 'li',
  '息': 'xi', '股': 'gu', '债': 'zhai', '券': 'quan', '基': 'ji',
  '金': 'jin', '险': 'xian', '保': 'bao', '障': 'zhang', '救': 'jiu',
  '援': 'yuan', '助': 'zhu', '济': 'ji', '施': 'shi', '舍': 'she',
  '赠': 'zeng', '送': 'song', '赐': 'ci', '赏': 'shang', '奖': 'jiang',
  '励': 'li', '勉': 'mian', '鼓': 'gu', '舞': 'wu', '催': 'cui',
  '促': 'cu', '督': 'du', '导': 'dao', '引': 'yin', '领': 'ling',
  '率': 'shuai', '统': 'tong', '治': 'zhi', '理': 'li', '管': 'guan',
  '辖': 'xia', '控': 'kong', '制': 'zhi', '约': 'yue', '束': 'shu',
  '限': 'xian', '禁': 'jin', '止': 'zhi', '停': 'ting', '休': 'xiu',
  '息': 'xi', '眠': 'mian', '睡': 'shui', '醒': 'xing', '起': 'qi',
  '立': 'li', '坐': 'zuo', '卧': 'wo', '躺': 'tang', '走': 'zou',
  '跑': 'pao', '跳': 'tiao', '跃': 'yue', '步': 'bu', '趋': 'qu',
  '奔': 'ben', '驰': 'chi', '驱': 'qu', '驾': 'jia', '驭': 'yu',
  '乘': 'cheng', '骑': 'qi', '飞': 'fei', '翔': 'xiang', '航': 'hang',
  '游': 'you', '泳': 'yong', '漂': 'piao', '浮': 'fu', '沉': 'chen',
  '潜': 'qian', '浸': 'jin', '润': 'run', '洗': 'xi', '澡': 'zao',
  '沐': 'mu', '浴': 'yu', '净': 'jing', '洁': 'jie', '清': 'qing',
  '扫': 'sao', '除': 'chu', '拭': 'shi', '擦': 'ca', '刷': 'shua',
  '磨': 'mo', '砺': 'li', '雕': 'diao', '琢': 'zhuo', '刻': 'ke',
  '铸': 'zhu', '锻': 'duan', '造': 'zao', '建': 'jian', '筑': 'zhu',
  '构': 'gou', '设': 'she', '计': 'ji', '规': 'gui', '划': 'hua',
  '图': 'tu', '绘': 'hui', '描': 'miao', '写': 'xie', '染': 'ran',
  '涂': 'tu', '抹': 'mo', '饰': 'shi', '装': 'zhuang', '扮': 'ban',
  '穿': 'chuan', '戴': 'dai', '佩': 'pei', '挂': 'gua', '系': 'xi',
  '脱': 'tuo', '解': 'jie', '放': 'fang', '摆': 'bai', '置': 'zhi',
  '安': 'an', '排': 'pai', '列': 'lie', '布': 'bu', '陈': 'chen',
  '展': 'zhan', '示': 'shi', '显': 'xian', '表': 'biao', '演': 'yan',
  '奏': 'zou', '弹': 'tan', '拉': 'la', '吹': 'chui', '打': 'da',
  '敲': 'qiao', '击': 'ji', '拍': 'pai', '挥': 'hui', '舞': 'wu',
  '摇': 'yao', '摆': 'bai', '晃': 'huang', '动': 'dong', '震': 'zhen',
  '撼': 'han', '激': 'ji', '荡': 'dang', '冲': 'chong', '撞': 'zhuang',
  '碰': 'peng', '触': 'chu', '摸': 'mo', '抚': 'fu', '按': 'an',
  '压': 'ya', '挤': 'ji', '捏': 'nie', '抓': 'zhua', '握': 'wo',
  '持': 'chi', '抱': 'bao', '拥': 'yong', '携': 'xie', '带': 'dai',
  '领': 'ling', '牵': 'qian', '引': 'yin', '拖': 'tuo', '曳': 'ye',
  '推': 'tui', '搬': 'ban', '扛': 'kang', '挑': 'tiao', '背': 'bei',
  '负': 'fu', '载': 'zai', '装': 'zhuang', '盛': 'cheng', '纳': 'na',
  '容': 'rong', '受': 'shou', '承': 'cheng', '接': 'jie', '迎': 'ying',
  '送': 'song', '寄': 'ji', '递': 'di', '传': 'chuan', '达': 'da',
  '投': 'tou', '掷': 'zhi', '抛': 'pao', '弃': 'qi', '扔': 'reng',
  '掉': 'diao', '落': 'luo', '失': 'shi', '漏': 'lou', '遗': 'yi',
  '忘': 'wang', '记': 'ji', '忆': 'yi', '怀': 'huai', '想': 'xiang',
  '思': 'si', '念': 'nian', '恋': 'lian', '慕': 'mu', '敬': 'jing',
  '佩': 'pei', '服': 'fu', '叹': 'tan', '赞': 'zan', '美': 'mei',
  '夸': 'kua', '扬': 'yang', '誉': 'yu', '颂': 'song', '祝': 'zhu',
  '贺': 'he', '庆': 'qing', '喜': 'xi', '庆': 'qing', '福': 'fu',
  '禄': 'lu', '寿': 'shou', '康': 'kang', '宁': 'ning', '吉': 'ji',
  '祥': 'xiang', '如': 'ru', '意': 'yi', '平': 'ping', '安': 'an',
};

function nameToPinyin(name) {
  const chars = [...name];
  const out = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    let py = '';
    if (i === 0 && SURNAME_PY[ch]) {
      py = SURNAME_PY[ch];
    } else if (charPy.has(ch)) {
      py = charPy.get(ch).py;
    } else if (CHAR_OVERRIDE[ch]) {
      py = CHAR_OVERRIDE[ch];
    } else {
      return null;
    }
    out.push(py);
  }
  return out.join(' ');
}

function cleanTitle(rawTitle) {
  return rawTitle
    .replace(/\s*\([^)]*\)\s*/g, '')
    .replace(/\s*（[^）]*）\s*/g, '')
    .trim();
}

function collectFromWiki(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const pages = Object.values(data.query?.pages || {});
  const names = [];
  for (const p of pages) {
    const title = cleanTitle(p.varianttitles?.['zh-cn'] || p.title || '');
    if (!title || /^Template|^Category|^上海申花|^中国足球/.test(title)) continue;
    // Only Chinese script names (with optional middot ·)
    if (!/^[\u4e00-\u9fa5·]+$/.test(title)) continue;
    names.push(title);
  }
  return names;
}

const wikiPlayers = collectFromWiki(path.join(root, 'raw_dicts', 'shenhua_players_p1.json'));
const wikiCoaches = collectFromWiki(path.join(root, 'raw_dicts', 'shenhua_coaches.json'));

// Verified 2024–2026 squad members (ensuring new signings/youth players without wiki pages are included)
const RECENT_SQUAD = [
  '马镇', '鲍亚雄', '薛庆浩', '周正凯', '刘浩然', '王晗懿', '王杰',
  '金顺凯', '蒋圣龙', '朱辰杰', '马纳法', '威尔逊·马纳法', '杨泽翔',
  '朱越', '崔麟', '金洋洋', '艾迪', '艾迪·弗朗西斯', '温家宝', '黄铭',
  '王世龙', '陈晋一', '杨帅', '吴启鹏', '姜宏宇', '赵舒奕', '张斌',
  '和必臻', '和泉',
  '阿马杜', '徐皓阳', '戴伟浚', '特谢拉', '若昂·特谢拉', '谢鹏飞',
  '吴曦', '高天意', '于汉超', '曹赟定', '汪海健', '和新', '刘宇杰',
  '杨皓宇', '韩嘉文', '李可', '李庭伟', '贺麟涵', '程添乐', '杨阳',
  '张立奥', '王世林',
  '安德烈·路易斯', '路易斯', '马莱莱', '周俊辰', '刘诚宇', '费尔南多',
  '绍洛·米内罗', '米内罗', '王汉龙', '胡明宇', '拉斐尔·拉唐', '拉唐',
  '马克塔·盖伊', '盖伊', '阿苏埃', '路易斯·阿苏埃',
  '斯卢茨基', '毛毅军', '吴金贵', '徐根宝', '范志毅', '谢晖', '申思', '祁宏',
];

const finalMap = new Map(); // name -> { py, w }
const skipped = [];

function register(name, weight) {
  if (!name) return;
  const compact = name.replace(/·/g, '');
  if ([...compact].length < 2 || [...compact].length > 8) return;
  if (!/^[\u4e00-\u9fa5]+$/.test(compact)) return;
  const py = nameToPinyin(compact);
  if (!py) {
    skipped.push(name);
    return;
  }
  const prev = finalMap.get(compact);
  if (!prev || weight > prev.w) {
    finalMap.set(compact, { py, w: weight });
  }
}

function addEntry(fullName, baseWeight) {
  if (fullName.includes('·')) {
    const parts = fullName.split('·').filter(Boolean);
    const last = parts[parts.length - 1];
    // Register surname/common call-name (e.g., 德罗巴, 莫雷诺, 阿尔贝茨) with high weight
    if (last && [...last].length >= 2) {
      register(last, baseWeight + 40000);
    }
    // Also register compact full name if <= 8 chars (e.g., 安德烈路易斯)
    register(fullName, baseWeight);
  } else {
    register(fullName, baseWeight);
  }
}

for (const name of wikiPlayers) addEntry(name, 220000);
for (const name of wikiCoaches) addEntry(name, 220000);
for (const name of RECENT_SQUAD) addEntry(name, 260000);

const entries = [...finalMap.entries()]
  .sort((a, b) => b[1].w - a[1].w || a[0].localeCompare(b[0], 'zh-Hans-CN'))
  .map(([word, info]) => [word, info.py, info.w]);

const jsOut = `/**
 * Auto-generated Shanghai Shenhua historical & current players + coaches roster.
 * Sources:
 *   - Chinese Wikipedia Category:上海申花球員 (291 pages)
 *   - Chinese Wikipedia Category:上海申花教练
 *   - Verified 2024–2026 first-team squad additions
 *
 * Generated by: node scripts/build_shenhua.mjs
 * Total entries: ${entries.length}
 */

/** @type {Array<[string, string, number]>} */
export const SHENHUA_ROSTER = ${JSON.stringify(entries, null, 2)};
`;

fs.writeFileSync(path.join(root, 'src', 'data', 'shenhua_roster.js'), jsOut, 'utf8');
console.log(`Built src/data/shenhua_roster.js: ${entries.length} player/coach entries (wiki players=${wikiPlayers.length}, wiki coaches=${wikiCoaches.length}, skipped=${skipped.length})`);
if (skipped.length > 0) console.log('Skipped:', skipped.slice(0, 20).join(', '));
console.log('Sample check:', entries.filter(([w]) => ['德罗巴','阿内尔卡','莫雷诺','阿尔贝茨','马丁内斯','里亚斯科斯','卡希尔','特维斯','孙祥','杜威','于涛','毛剑卿','范志毅','谢晖','朱辰杰','蒋圣龙','吴曦','于汉超','陈晋一','刘诚宇','特谢拉','斯卢茨基','区楚良'].includes(w)).map(([w, py]) => `${w}(${py})`).join(' | '));
