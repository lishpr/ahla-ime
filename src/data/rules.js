/**
 * V2 Lightweight sentence-level rewrite rules (pluggable rewriter layer).
 * Includes:
 *   1. SEPARABLE_VERBS: Chinese/Wu 离合词 rules that handle arbitrary infixes
 *      inside verb-object compounds (e.g. 洗了个澡 -> 汏了个浴, 睡了个觉 -> 困了个觉,
 *      理了个发 -> 剃了个头, 说了两句话 -> 讲了两句闲话).
 *   2. REWRITE_RULES: General pattern rewrites for common translationese patterns.
 *
 * V3 hook: An async LLM/API rewriter can plug into the exact same pipeline later.
 */

/**
 * Common infix patterns allowed inside separable verb-object compounds (离合词).
 */
const INFIX = '([了过完好着个一二两三几件顿趟次下点会会儿歇半天整勿不痛快够辆部句长短早晚大]){1,5}';

/** @type {Array<{id: string, name: string, pattern: RegExp, replace: string, note: string}>} */
export const SEPARABLE_VERB_RULES = [
  {
    id: 'sep-xizao',
    name: '离合词：洗…澡 → 汏…浴',
    pattern: new RegExp(`(?:洗|汏)${INFIX}(?:澡|浴)`, 'g'),
    replace: (m) => '汏' + m.slice(1, -1) + '浴',
    note: '自动识别“洗了个澡 / 洗完澡 / 洗过澡”等离合结构',
  },
  {
    id: 'sep-xilian',
    name: '离合词：洗…脸 → 汏…面',
    pattern: new RegExp(`(?:洗|汏)${INFIX}(?:脸|面)`, 'g'),
    replace: (m) => '汏' + m.slice(1, -1) + '面',
    note: '自动识别“洗了个脸 / 洗完脸”等离合结构',
  },
  {
    id: 'sep-xitou',
    name: '离合词：洗…头 → 汏…头',
    pattern: new RegExp(`洗${INFIX}头`, 'g'),
    replace: (m) => '汏' + m.slice(1),
    note: '自动识别“洗了个头 / 洗完头”等离合结构',
  },
  {
    id: 'sep-xijiao',
    name: '离合词：洗…脚 → 汏…脚',
    pattern: new RegExp(`洗${INFIX}脚`, 'g'),
    replace: (m) => '汏' + m.slice(1),
    note: '自动识别“洗了个脚 / 洗完脚”等离合结构',
  },
  {
    id: 'sep-xi-yifu',
    name: '离合词：洗…衣服 → 汏…衣裳',
    pattern: new RegExp(`(?:洗|汏)${INFIX}(?:衣服|衣裳)`, 'g'),
    replace: (m) => '汏' + m.slice(1).replace(/衣服$/, '衣裳'),
    note: '自动识别“洗了件衣服 / 洗完衣服”等离合结构',
  },
  {
    id: 'sep-shuijiao',
    name: '离合词：睡…觉 → 困…觉',
    pattern: new RegExp(`(?:睡|困)${INFIX}觉`, 'g'),
    replace: (m) => '困' + m.slice(1).replace(/不着/, '勿着'),
    note: '自动识别“睡了个觉 / 睡不着觉 / 睡完觉”等离合结构',
  },
  {
    id: 'sep-lifa',
    name: '离合词：理…发 → 剃…头',
    pattern: new RegExp(`理${INFIX}发`, 'g'),
    replace: (m) => '剃' + m.slice(1, -1) + '头',
    note: '自动识别“理了个发 / 理完发”等离合结构',
  },
  {
    id: 'sep-shaijiao',
    name: '离合词：摔…跤 → 跌…跤',
    pattern: new RegExp(`摔${INFIX}跤`, 'g'),
    replace: (m) => '跌' + m.slice(1),
    note: '自动识别“摔了一跤 / 摔了个跤”等离合结构',
  },
  {
    id: 'sep-chuan-yifu',
    name: '离合词：穿…衣服 → 着…衣裳',
    pattern: new RegExp(`(?:穿|着)${INFIX}(?:衣服|衣裳)`, 'g'),
    replace: (m) => '着' + m.slice(1).replace(/衣服$/, '衣裳'),
    note: '自动识别“穿了件衣服 / 穿好衣服”等离合结构',
  },
  {
    id: 'sep-tuo-yifu',
    name: '离合词：脱…衣服 → 脱…衣裳',
    pattern: new RegExp(`脱${INFIX}衣服`, 'g'),
    replace: (m) => '脱' + m.slice(1).replace(/衣服$/, '衣裳'),
    note: '自动识别“脱了件衣服”等离合结构',
  },
  {
    id: 'sep-shuohua',
    name: '离合词：说…话 → 讲…闲话',
    pattern: new RegExp(`(?:说|讲)${INFIX}话`, 'g'),
    replace: (m) => '讲' + m.slice(1, -1) + '闲话',
    note: '自动识别“说句话 / 说了两句话”等离合结构',
  },
  {
    id: 'sep-sanbu',
    name: '离合词：散…步 → 荡…马路',
    pattern: new RegExp(`散${INFIX}步`, 'g'),
    replace: (m) => '荡' + m.slice(1, -1).replace(/了个$/, '了趟').replace(/个$/, '趟') + '马路',
    note: '自动识别“散了个步 / 散会儿步”等离合结构',
  },
  {
    id: 'sep-liaotian',
    name: '离合词：聊…天 → 轧…山河',
    pattern: new RegExp(`聊${INFIX}天`, 'g'),
    replace: (m) => '轧' + m.slice(1, -1).replace(/一会儿|会儿|会/, '歇') + '山河',
    note: '自动识别“聊了会儿天 / 聊了半天天”等离合结构',
  },
  {
    id: 'sep-dache',
    name: '离合词：打…车 → 拉…差头',
    pattern: new RegExp(`(?:打|拉|叫)(?:了)?(?:个|一辆|辆|部)(?:出租车|差头|车)`, 'g'),
    replace: (m) => {
      const hasLe = m.includes('了');
      return hasLe ? (m.includes('一辆') ? '拉了一部差头' : '拉了部差头') : '拉部差头';
    },
    note: '自动识别“打了个车 / 打了一辆车 / 打了一辆出租车”等离合结构',
  },
  {
    id: 'sep-cazhuozi',
    name: '离合词：擦…桌子 → 揩…台子',
    pattern: new RegExp(`(?:擦|揩)${INFIX}(?:桌子|台子)`, 'g'),
    replace: (m) => '揩' + m.slice(1).replace(/桌子$/, '台子'),
    note: '自动识别“擦了擦桌子”等离合结构',
  },
  {
    id: 'sep-shaitaiyang',
    name: '离合词：晒…太阳 → 孵…太阳',
    pattern: new RegExp(`晒${INFIX}(?:太阳|日头)`, 'g'),
    replace: (m) => '孵' + m.slice(1).replace(/一会儿|会儿|会/, '歇'),
    note: '自动识别“晒会儿太阳 / 晒了个太阳”等离合结构',
  },
  {
    id: 'sep-wan',
    name: '离合词：玩…会儿 → 白相…歇',
    pattern: new RegExp(`(?:玩|白相)(?:了)?(?:一会儿|会儿|一阵|一天|一整天|半天)`, 'g'),
    replace: (m) => m.replace(/^(?:玩|白相)/, '白相').replace(/一会儿|会儿/, '一歇'),
    note: '自动识别“玩了一会儿 / 玩了一整天”等离合结构',
  },
  {
    id: 'sep-chaojia',
    name: '离合词：吵…架 → 相骂…',
    pattern: new RegExp(`吵${INFIX}架`, 'g'),
    replace: (m) => {
      const inner = m.slice(1, -1);
      if (inner === '了' || inner === '了一' || inner === '了个') return '相骂了一顿';
      if (inner === '过') return '相过骂';
      return `相骂${inner}`;
    },
    note: '自动识别“吵了一架 / 吵过架”等离合结构',
  },
  {
    id: 'sep-dajia',
    name: '离合词：打…架 → 相打…',
    pattern: new RegExp(`打${INFIX}架`, 'g'),
    replace: (m) => {
      const inner = m.slice(1, -1);
      if (inner === '了' || inner === '了一' || inner === '了个') return '相打了一顿';
      if (inner === '过') return '相过打';
      return `相打${inner}`;
    },
    note: '自动识别“打了一架 / 打过架”等离合结构',
  },
];

/** @type {Array<{id: string, name: string, pattern: RegExp, replace: string | ((m: string) => string), note: string}>} */
export const REWRITE_RULES = [
  ...SEPARABLE_VERB_RULES,
  {
    id: 'zuo-sa-ne',
    name: '做啥呢 → 做啥',
    pattern: /做啥(呢|啦|啊)$/g,
    replace: '做啥',
    note: '去掉冗余普通话语气词',
  },
  {
    id: 'le-hai-zai',
    name: '勒海…吗 → 勒海…伐',
    pattern: /(勒海[^，。？！?!]+?)吗/g,
    replace: '$1伐',
    note: '疑问句尾助词本地化',
  },
  {
    id: 'hao-le-ma',
    name: '好了吗 → 好了伐',
    pattern: /好了吗/g,
    replace: '好了伐',
    note: '疑问语气词转换',
  },
  {
    id: 'dao-le-ma',
    name: '到了吗 → 到了伐',
    pattern: /到了吗/g,
    replace: '到了伐',
    note: '高频寒暄疑问句尾转换',
  },
  {
    id: 'xiang-qu-ma',
    name: '想去吗 → 想去伐',
    pattern: /想去吗/g,
    replace: '想去伐',
    note: '句尾疑问助词转换',
  },
  {
    id: 'zhe-ge-ne',
    name: '搿个哪能 → 搿个哪能',
    pattern: /哪能办呢/g,
    replace: '哪能办',
    note: '去掉冗余“呢”',
  },
  {
    id: 'du-pi-e',
    name: '饿了 → 肚皮饿了',
    pattern: /^我饿了$/g,
    replace: '我肚皮饿了',
    note: '口语身体词补充',
  },
  {
    id: 'zai-na-li',
    name: '勒海啥地方 → 勒啥地方',
    pattern: /勒海啥地方/g,
    replace: '勒啥地方',
    note: '处所表达精简更顺口',
  },
  {
    id: 'tai-adj-le',
    name: '忒…了 → 忒…了/…煞',
    pattern: /太([\u4e00-\u9fa5]{1,2})了/g,
    replace: '忒$1了',
    note: '“太X了”转“忒X了”',
  },
  {
    id: 'wo-bu-xiang-qu',
    name: '我勿想去 → 我覅去',
    pattern: /我勿想去/g,
    replace: '我覅去',
    note: '高频口语自然缩略',
  },
  {
    id: 'wo-zai-chi',
    name: '勒海吃饭 → 勒海吃饭',
    pattern: /勒海勒海/g,
    replace: '勒海',
    note: '去重连续“勒海”',
  },
  {
    id: 'mei-you-dedup',
    name: '呒没有 → 呒没',
    pattern: /呒没有/g,
    replace: '呒没',
    note: '消除局部双词叠加',
  },
  {
    id: 'hen-hao',
    name: '交关好 → 交关好',
    pattern: /交关交关/g,
    replace: '交关',
    note: '去重程度副词',
  },
  {
    id: 'de-ge-fix',
    name: '啥个的 → 啥个',
    pattern: /个个$/g,
    replace: '个',
    note: '避免句尾助词重复',
  },
  {
    id: 'veq-qiao-merge',
    name: '勿要 → 覅',
    pattern: /勿要/g,
    replace: '覅',
    note: '自动合音成“覅”',
  },
  {
    id: 'ni-le-hai',
    name: '侬勒海做啥 → 侬勒海做啥',
    pattern: /侬勒海做啥呢/g,
    replace: '侬勒海做啥',
    note: '日常问候地道化',
  },
  {
    id: 'chi-fan-ma',
    name: '吃饭吗 → 吃过伐',
    pattern: /吃饭吗/g,
    replace: '吃过伐',
    note: '经典上海寒暄',
  },
  {
    id: 'hao-le-ma',
    name: '好了吗 → 好伐 / 好了伐',
    pattern: /好了吗/g,
    replace: '好了伐',
    note: '疑问语气词转换',
  },
  {
    id: 'hui-jia-ba',
    name: '转去吧 → 转去伐',
    pattern: /转去吧/g,
    replace: '转去伐',
    note: '句尾建议语气转换',
  },
  {
    id: 'fa-a-trim',
    name: '伐啊/伐呀 → 伐',
    pattern: /伐[啊呀]+$/g,
    replace: '伐',
    note: '去掉“你去不去啊”转换后的多余语气词',
  },
  {
    id: 'zuo-sa-le-hai',
    name: '侬在做啥 → 侬勒海做啥',
    pattern: /侬在做啥/g,
    replace: '侬勒海做啥',
    note: '补全进行体“勒海”',
  },
];
