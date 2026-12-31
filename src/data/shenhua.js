import { SHENHUA_ROSTER } from './shenhua_roster.js';

/**
 * Shanghai Shenhua (上海申花) vocabulary pack:
 * Club terms, stadiums, fan groups, chants, plus 441 historical & current players/coaches
 * sourced from Chinese Wikipedia (Category:上海申花球員 & Category:上海申花教练) + 2024–2026 squad.
 */

/** @type {Array<[string, string, number]>} */
const SHENHUA_CORE = [
  // 俱乐部与赛事文化
  ['上海申花', 'shang hai shen hua', 650000],
  ['申花', 'shen hua', 620000],
  ['久事', 'jiu shi', 180000],
  ['久事申花', 'jiu shi shen hua', 200000],
  ['申花队', 'shen hua dui', 280000],
  ['申花球迷', 'shen hua qiu mi', 260000],
  ['申花精神', 'shen hua jing shen', 200000],
  ['申花是冠军', 'shen hua shi guan jun', 420000],
  ['不狂不放不申花', 'bu kuang bu fang bu shen hua', 450000],
  ['上海德比', 'shang hai de bi', 360000],
  ['中国足协杯', 'zhong guo zu xie bei', 180000],
  ['足协杯', 'zu xie bei', 260000],
  ['超级杯', 'chao ji bei', 260000],
  ['亚冠', 'ya guan', 240000],
  ['中超', 'zhong chao', 320000],
  ['绝杀', 'jue sha', 280000],
  ['逆转', 'ni zhuan', 240000],
  ['点球', 'dian qiu', 260000],
  ['乌龙球', 'wu long qiu', 180000],
  ['越位', 'yue wei', 200000],
  ['主力阵容', 'zhu li zhen rong', 180000],
  ['首发出场', 'shou fa chu chang', 160000],
  ['换人', 'huan ren', 160000],
  ['看台', 'kan tai', 220000],
  ['远征军', 'yuan zheng jun', 200000],
  ['主场', 'zhu chang', 240000],
  ['客场', 'ke chang', 220000],
  ['死忠看台', 'si zhong kan tai', 180000],

  // 球场与基地
  ['虹口足球场', 'hong kou zu qiu chang', 360000],
  ['虹口', 'hong kou', 320000],
  ['八万人', 'ba wan ren', 380000],
  ['八万人体育场', 'ba wan ren ti yu chang', 320000],
  ['上海体育场', 'shang hai ti yu chang', 320000],
  ['康桥基地', 'kang qiao ji di', 280000],
  ['康桥', 'kang qiao', 240000],
  ['江湾体育场', 'jiang wan ti yu chang', 180000],

  // 球迷会与应援
  ['蓝魔', 'lan mo', 320000],
  ['蓝宝', 'lan bao', 220000],
  ['蓝魄', 'lan po', 200000],
  ['蓝血人', 'lan xue ren', 260000],
  ['蓝血', 'lan xue', 220000],
  ['蓝色海洋', 'lan se hai yang', 220000],
  ['模子', 'mo zi', 260000],
  ['花帅', 'hua shuai', 180000],
  ['申花加油', 'shen hua jia you', 320000],

  // 主教练与传奇名宿
  ['斯卢茨基', 'si lu ci ji', 380000],
  ['毛毅军', 'mao yi jun', 220000],
  ['范志毅', 'fan zhi yi', 300000],
  ['谢晖', 'xie hui', 240000],
  ['申思', 'shen si', 180000],
  ['祁宏', 'qi hong', 180000],
  ['吴承瑛', 'wu cheng ying', 180000],
  ['曹赟定', 'cao yun ding', 240000],
  ['毛剑卿', 'mao jian qing', 220000],
  ['莫雷诺', 'mo lei nuo', 240000],
  ['德罗巴', 'de luo ba', 240000],
  ['登巴巴', 'deng ba ba', 200000],
  ['瓜林', 'gua lin', 160000],
  ['金信煜', 'jin xin yu', 160000],

  // 2024–2026 核心阵容与外援
  ['吴曦', 'wu xi', 320000],
  ['朱辰杰', 'zhu chen jie', 340000],
  ['蒋圣龙', 'jiang sheng long', 340000],
  ['于汉超', 'yu han chao', 320000],
  ['陈晋一', 'chen jin yi', 260000],
  ['杨泽翔', 'yang ze xiang', 240000],
  ['高天意', 'gao tian yi', 260000],
  ['徐皓阳', 'xu hao yang', 260000],
  ['汪海健', 'wang hai jian', 240000],
  ['谢鹏飞', 'xie peng fei', 240000],
  ['鲍亚雄', 'bao ya xiong', 220000],
  ['杨帅', 'yang shuai', 180000],
  ['刘诚宇', 'liu cheng yu', 220000],
  ['杨皓宇', 'yang hao yu', 200000],
  ['特谢拉', 'te xie la', 300000],
  ['马纳法', 'ma na fa', 240000],
  ['安德烈路易斯', 'an de lie lu yi si', 220000],
  ['路易斯', 'lu yi si', 240000],
  ['米内罗', 'mi nei luo', 220000],
  ['阿苏埃', 'a su ai', 200000],
  ['拉唐', 'la tang', 180000],
  ['盖伊', 'gai yi', 180000],
];

// Merge core terms + full historical/current player & coach roster (deduping by word)
const _shMap = new Map();
for (const entry of [...SHENHUA_CORE, ...SHENHUA_ROSTER]) {
  const prev = _shMap.get(entry[0]);
  if (!prev || entry[2] > prev[2]) {
    _shMap.set(entry[0], entry);
  }
}
export const SHENHUA_WORDS = Array.from(_shMap.values());
